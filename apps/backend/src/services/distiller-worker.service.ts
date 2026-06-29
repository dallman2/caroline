import { logger } from '@caroline/shared';
import { validateToolCall } from '@caroline/shared/node';
import { WHITEBOARD_TOOLS } from '@caroline/shared/node';
import type { LobbyDoc } from '@caroline/shared';
import { RedisService } from './redis.service';
import type { SyncService, DistillerToolCall } from './sync.service';
import { createLLMClient, getDefaultModel, isDeepSeekProvider, type DeepSeekChatCompletionCreateParams, constructDistillerContext } from '@caroline/shared/node';
import type { OpenAI } from 'openai';
import { Counter, Gauge } from 'prom-client';

const GROUP_NAME = 'distiller';
const XAUTOCLAIM_IDLE_MS = 30_000;
const MAX_DELIVERY_COUNT = 3;
const BATCH_COUNT = 100;
const BLOCK_MS = 5000;

interface StreamEntry {
  userId: string;
  type: string;
  content: string;
  timestamp: string;
  [key: string]: string;
}

const distillerInProcessCycles = new Counter({
  name: 'distiller_in_process_cycles_total',
  help: 'Total number of distillation cycles run in-process',
  labelNames: ['lobby_id'],
});

const distillerInProcessLlmLatency = new Gauge({
  name: 'distiller_in_process_llm_latency_ms',
  help: 'LLM call latency in ms for in-process distiller',
  labelNames: ['lobby_id'],
});

const distillerInProcessPending = new Gauge({
  name: 'distiller_in_process_pending_total',
  help: 'Number of pending entries in consumer group per lobby (in-process)',
  labelNames: ['lobby_id'],
});

const distillerInProcessDlqTotal = new Counter({
  name: 'distiller_in_process_dlq_total',
  help: 'Total entries dead-lettered by in-process distiller',
  labelNames: ['lobby_id'],
});

const distillerInProcessReclaimedTotal = new Counter({
  name: 'distiller_in_process_reclaimed_total',
  help: 'Total entries reclaimed via XAUTOCLAIM by in-process distiller',
});

export class DistillerWorkerService {
  private workerId: string;
  private groupName = GROUP_NAME;
  private llmClient: ReturnType<typeof createLLMClient>;
  private running = false;

  constructor(
    private redisService: RedisService,
    private syncService: SyncService,
  ) {
    this.workerId = `distiller-inproc-${process.pid}`;
    this.llmClient = createLLMClient();
  }

  async start(): Promise<void> {
    this.running = true;
    logger.info('In-process distiller worker starting', { workerId: this.workerId });
    void this.workerLoop();
  }

  stop(): void {
    this.running = false;
    logger.info('In-process distiller worker stopping', { workerId: this.workerId });
  }

  private async workerLoop(): Promise<void> {
    while (this.running) {
      try {
        const lobbyIds = await this.redisService.getActiveLobbies();

        const lobbyRecency: Array<{ lobbyId: string; lastMs: number }> = [];
        for (const lobbyId of lobbyIds) {
          const lastMs = await this.redisService.getLatestStreamTimestamp(lobbyId);
          lobbyRecency.push({ lobbyId, lastMs });
        }
        lobbyRecency.sort((a, b) => b.lastMs - a.lastMs);

        for (const { lobbyId } of lobbyRecency) {
          await this.processLobby(lobbyId);
        }

        await new Promise(resolve => setTimeout(resolve, 15000));
      } catch (error) {
        logger.error('Error in in-process distiller worker loop', { error: error as Error });
        await new Promise(resolve => setTimeout(resolve, 20000));
      }
    }
  }

  private async processLobby(lobbyId: string): Promise<void> {
    const reclaimed = await this.reclaimStaleEntries(lobbyId);
    const newEntries = await this.redisService.readGroupStream(
      lobbyId, this.groupName, this.workerId, BATCH_COUNT, BLOCK_MS
    );

    const seenIds = new Set<string>();
    const combined: Array<{ id: string; fields: Record<string, string> }> = [];
    for (const entry of [...reclaimed, ...newEntries]) {
      if (!seenIds.has(entry.id)) {
        seenIds.add(entry.id);
        combined.push(entry);
      }
    }

    if (combined.length === 0) {
      await this.updatePendingGauge(lobbyId);
      return;
    }

    const allEntryIds = combined.map(e => e.id);
    // Redis stream boundary: XREADGROUP returns Record<string, string>
    const transcripts = this.mergeTranscripts(combined.map(e => ({ ...e.fields, id: e.id } as unknown as StreamEntry)));
    if (transcripts.length === 0) {
      await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
      return;
    }

    // Direct snapshot access (no HTTP roundtrip)
    // Automerge WASM snapshot → typed LobbyDoc boundary
    let doc: LobbyDoc;
    try {
      const automergeDoc = await this.syncService.getSnapshot(lobbyId);
      doc = automergeDoc as unknown as LobbyDoc;
    } catch (err) {
      logger.error('Failed to get lobby snapshot in-process', {
        lobbyId,
        error: { message: err instanceof Error ? err.message : String(err) },
      });
      return;
    }

    const messages = constructDistillerContext(
      doc.whiteboard,
      transcripts.map(t => ({ userId: t.userId, content: t.content, timestamp: t.timestamp }))
    );

    const hasTranscriptContent = transcripts.length > 0;

    const LLM_MAX_RETRIES = 2;
    let llmResponse: OpenAI.Chat.Completions.ChatCompletion | null = null;
    let llmLatency = 0;
    let llmError: string | undefined;

    for (let llmAttempt = 0; llmAttempt <= LLM_MAX_RETRIES; llmAttempt++) {
      try {
        const llmStartTime = Date.now();
        const baseParams: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
          model: getDefaultModel(),
          messages,
          tools: WHITEBOARD_TOOLS,
          tool_choice: hasTranscriptContent ? 'required' : 'auto',
          temperature: 0.3,
          parallel_tool_calls: true,
        };
        const params = (isDeepSeekProvider()
          ? { ...baseParams, thinking: { type: 'disabled' as const } }
          : baseParams) as DeepSeekChatCompletionCreateParams;
        llmResponse = await this.llmClient.chat.completions.create(params);
        llmLatency = Date.now() - llmStartTime;
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        llmError = msg;
        if (llmAttempt < LLM_MAX_RETRIES) {
          const backoff = 1000 * Math.pow(2, llmAttempt);
          logger.warn('In-process LLM call failed, retrying', {
            lobbyId, attempt: llmAttempt + 1, maxRetries: LLM_MAX_RETRIES, delayMs: backoff,
            error: { message: msg },
          });
          await new Promise(resolve => setTimeout(resolve, backoff));
        } else {
          logger.error('In-process LLM call failed after max retries', {
            lobbyId, attempts: llmAttempt + 1, error: { message: msg },
          });
        }
      }
    }

    if (!llmResponse) {
      logger.warn('Skipping distillation — in-process LLM call failed', {
        lobbyId, error: { message: llmError || 'unknown LLM error' },
      });
      return;
    }

    distillerInProcessLlmLatency.set({ lobby_id: lobbyId }, llmLatency);

    const choice = llmResponse.choices[0]?.message;
    logger.info('In-process LLM response received', {
      lobbyId, latencyMs: llmLatency,
      model: llmResponse.model || 'unknown',
      finishReason: choice?.refusal ? 'refusal' : (choice?.tool_calls?.length ? 'tool_calls' : 'stop'),
      usage: llmResponse.usage ? {
        prompt: llmResponse.usage.prompt_tokens,
        completion: llmResponse.usage.completion_tokens,
        total: llmResponse.usage.total_tokens,
      } : undefined,
    });

    const toolCalls = choice?.tool_calls;
    if (toolCalls && toolCalls.length > 0) {
      const parsedCalls = this.parseToolCalls(toolCalls, lobbyId);

      if (parsedCalls.length > 0) {
        // Direct in-process call (no HTTP/serialization roundtrip)
        const results = parsedCalls.map(call => {
          const result = validateToolCall(call.name, call.args);
          return { name: call.name, ...result };
        });

        const validCalls: DistillerToolCall[] = [];
        for (const r of results) {
          if (r.success) {
            if (r.warnings?.length) {
              logger.warn('In-process coerce distiller tool call', {
                lobbyId, name: r.name, warnings: r.warnings,
              });
            }
            validCalls.push({ name: r.name, args: r.data });
          } else {
            logger.warn('In-process distiller tool call failed validation', {
              lobbyId,
              name: 'name' in r ? r.name : 'unknown',
              error: { message: 'error' in r && r.error ? r.error : 'unspecified error' },
            });
          }
        }

        if (validCalls.length > 0) {
          try {
            await this.syncService.applyDistillation(lobbyId, validCalls, 'distiller');
            distillerInProcessCycles.inc({ lobby_id: lobbyId });
            logger.info('In-process applied distillation updates', { lobbyId, callCount: validCalls.length });
            await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
          } catch (err) {
            logger.error('In-process distillation apply failed', {
              lobbyId,
              error: { message: err instanceof Error ? err.message : String(err) },
            });
            // Don't XACK — entries stay in PEL for XAUTOCLAIM reclaim
          }
        } else {
          logger.warn('In-process all tool calls failed validation', { lobbyId });
          await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
        }
      } else {
        logger.warn('In-process all tool calls had malformed JSON', { lobbyId });
        await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
      }
    } else {
      logger.info('In-process LLM chose not to act — no tool calls returned', { lobbyId });
      await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
    }
  }

  private parseToolCalls(
    toolCalls: OpenAI.Chat.Completions.ChatCompletionMessageToolCall[],
    lobbyId: string
  ): Array<{ name: string; args: Record<string, unknown> }> {
    const parsed: Array<{ name: string; args: Record<string, unknown> }> = [];
    for (const tc of toolCalls) {
      if (tc.type !== 'function') continue;
      try {
        parsed.push({
          name: tc.function.name,
          args: JSON.parse(tc.function.arguments),
        });
      } catch {
        logger.warn('In-process skipping malformed tool call arguments', {
          lobbyId, name: tc.function.name, raw: tc.function.arguments,
        });
      }
    }
    return parsed;
  }

  private mergeTranscripts(entries: StreamEntry[]): Array<{ userId: string; content: string; timestamp: string }> {
    const merged: Array<{ userId: string; content: string; timestamp: string }> = [];
    for (const entry of entries) {
      if (entry.type !== 'transcript') continue;
      const prev = merged[merged.length - 1];
      if (prev && prev.userId === entry.userId) {
        prev.content = prev.content + ' ' + entry.content;
        prev.timestamp = entry.timestamp;
      } else {
        merged.push({ userId: entry.userId, content: entry.content, timestamp: entry.timestamp });
      }
    }
    return merged;
  }

  private async reclaimStaleEntries(lobbyId: string): Promise<Array<{ id: string; fields: Record<string, string> }>> {
    const claimed: Array<{ id: string; fields: Record<string, string> }> = [];

    try {
      const entries = await this.redisService.autoclaimStale(
        lobbyId, this.groupName, this.workerId, XAUTOCLAIM_IDLE_MS, BATCH_COUNT
      );

      for (const entry of entries) {
        let deliveryCount = 1;
        try {
          const pendingInfo = await this.redisService.getPendingExtended(
            lobbyId, this.groupName, entry.id, entry.id, 1
          );
          if (pendingInfo[0]) {
            deliveryCount = pendingInfo[0].deliveryCount;
          }
        } catch {
          // Best-effort
        }

        if (deliveryCount > MAX_DELIVERY_COUNT) {
          await this.redisService.deadLetterEntry(lobbyId, this.groupName, entry.id, entry.fields);
          distillerInProcessDlqTotal.inc({ lobby_id: lobbyId });
          logger.warn('In-process dead-lettered entry after max delivery attempts', {
            lobbyId, entryId: entry.id, deliveryCount,
          });
        } else {
          distillerInProcessReclaimedTotal.inc();
          claimed.push(entry);
        }
      }
    } catch {
      // Best-effort reclaim
    }

    return claimed;
  }

  private async updatePendingGauge(lobbyId: string): Promise<void> {
    try {
      const count = await this.redisService.getPendingCount(lobbyId, this.groupName);
      distillerInProcessPending.set({ lobby_id: lobbyId }, count);
    } catch {
      // Best-effort
    }
  }
}
