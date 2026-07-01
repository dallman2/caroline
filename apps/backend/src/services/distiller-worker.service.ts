import { logger } from '@caroline/shared';
import { validateToolCall } from '@caroline/shared/node';
import { WHITEBOARD_TOOLS } from '@caroline/shared/node';
import type { LobbyDoc } from '@caroline/shared';
import { RedisService } from './redis.service';
import type { SyncService, DistillerToolCall } from './sync.service';
import { createLLMClient, getDefaultModel, isDeepSeekProvider, type DeepSeekChatCompletionCreateParams, constructDistillerContext } from '@caroline/shared/node';
import { hasNearDuplicate, isArrowDuplicate } from '@caroline/shared/node';
import type { OpenAI } from 'openai';
import { Counter, Gauge } from 'prom-client';

const GROUP_NAME = 'distiller';
const XAUTOCLAIM_IDLE_MS = 30_000;
const MAX_DELIVERY_COUNT = 3;
const BATCH_COUNT = 100;
const BLOCK_MS = 5000;
const CONTEXT_WINDOW = parseInt(process.env['DISTILLER_CONTEXT_WINDOW'] || '20', 10);

// LLM determinism (Phase 6 / Sprint 1): temperature=0 is the primary lever;
// seed is a best-effort cache reuse hint honored by DeepSeek via OpenAI-compat
// passthrough. Set DISTILLER_LLM_SEED=unset to disable seeding if provider
// drift becomes an issue.
const DISTILLER_LLM_SEED_RAW = process.env['DISTILLER_LLM_SEED'] ?? '42';
const DISTILLER_LLM_SEED = DISTILLER_LLM_SEED_RAW === 'unset' ? undefined : parseInt(DISTILLER_LLM_SEED_RAW, 10);

// Per-lobby sliding context window: retains recent transcript entries across
// distillation cycles so each LLM call sees richer conversational context.
interface BufferEntry {
  userId: string;
  content: string;
  timestamp: string;
  utteranceIds: string[];
}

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
  private contextWindow: Map<string, BufferEntry[]> = new Map();
  private rejectedActions: Map<string, Array<{ tool: string; shapeId: string; text: string; reason: string; similarShapeId?: string }>> = new Map();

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
    const currentTranscripts = this.mergeTranscripts(combined.map(e => ({ ...e.fields, id: e.id } as unknown as StreamEntry)));
    if (currentTranscripts.length === 0) {
      await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
      return;
    }

    // --- Sliding context window: merge current cycle with retained buffer ---
    const buffer = this.contextWindow.get(lobbyId) || [];
    // Deduplicate by utteranceId: current cycle takes precedence over buffer
    const currentUids = new Set(currentTranscripts.flatMap(t => t.utteranceIds));
    const retainedBuffer = buffer.filter(b => !b.utteranceIds.some(uid => currentUids.has(uid)));
    const fullTranscripts = [...retainedBuffer, ...currentTranscripts];
    // Prune buffer to max window size (sorted by recency from current cycle)
    this.contextWindow.set(lobbyId, fullTranscripts.slice(-CONTEXT_WINDOW));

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
      fullTranscripts.map(t => ({ userId: t.userId, content: t.content, timestamp: t.timestamp }))
    );

    // --- Surface rejected actions from previous cycle as LLM-visible feedback ---
    const previousRejections = this.rejectedActions.get(lobbyId);
    if (previousRejections && previousRejections.length > 0) {
      const rejectionLines = previousRejections.map(r =>
        `- ${r.tool} shapeId='${r.shapeId}' REJECTED: ${r.reason}`
      );
      const rejectionNote = `## Recently Rejected Tool Calls (your previous attempt was blocked — these shapes were NOT created)\n${rejectionLines.join('\n')}`;

      // Append to the user message (last message in the array)
      const lastMsg = messages[messages.length - 1];
      if (lastMsg && lastMsg.role === 'user') {
        lastMsg.content = rejectionNote + '\n\n' + (lastMsg.content as string);
      }

      // Clear after surfacing
      this.rejectedActions.set(lobbyId, []);
    }

    const hasTranscriptContent = fullTranscripts.length > 0;
    // Determine if the current batch has substantive content for retry heuristic
    const hasSubstantiveContent = currentTranscripts.some(t => t.content.trim().length > 0);

    const LLM_MAX_RETRIES = 2;
    let llmResponse: OpenAI.Chat.Completions.ChatCompletion | null = null;
    let llmLatency = 0;
    let llmError: string | undefined;

    for (let llmAttempt = 0; llmAttempt <= LLM_MAX_RETRIES; llmAttempt++) {
      try {
        const llmStartTime = Date.now();
        // LLM determinism (Phase 6 / Sprint 1): temperature=0 collapses token-sampling
        // variance; seed=42 (best-effort DeepSeek cache reuse) further nudges determinism.
        const baseParams: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
          model: getDefaultModel(),
          messages,
          tools: WHITEBOARD_TOOLS,
          tool_choice: hasTranscriptContent ? 'required' : 'auto',
          temperature: 0, // pinned — was 0.3
          parallel_tool_calls: true,
        };
        // DeepSeek API extension boundary — typed via DeepSeekChatCompletionCreateParams
        // in @caroline/shared; the openai SDK accepts arbitrary passthrough fields.
        const deepSeekExtensions: Partial<DeepSeekChatCompletionCreateParams> = isDeepSeekProvider()
          ? { thinking: { type: 'disabled' as const }, ...(DISTILLER_LLM_SEED !== undefined ? { seed: DISTILLER_LLM_SEED } : {}) }
          : {};
        const params = { ...baseParams, ...deepSeekExtensions } as DeepSeekChatCompletionCreateParams;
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

    // --- Retry-on-zero-toolcalls heuristic (Task 3.1) ---
    let retryResponse: OpenAI.Chat.Completions.ChatCompletion | null = null;
    let retryUsed = false;

    if ((!toolCalls || toolCalls.length === 0) && hasSubstantiveContent) {
      retryUsed = true;
      logger.info('In-process zero tool calls with substantive content — retrying with assertive prompt', { lobbyId });

      // Augment the user message, keep system message unchanged
      const retryMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
        ...messages.slice(0, -1),
        {
          role: 'user',
          content: (messages[messages.length - 1]?.content as string || '') +
            '\n\nThe conversation above contains substantive content. You MUST create at least one shape — a simple text note with the conversation topic is sufficient.',
        },
      ];

      for (let retryAttempt = 0; retryAttempt <= 0; retryAttempt++) {
        try {
          const retryStart = Date.now();
          // LLM determinism (Phase 6 / Sprint 1): temperature=0 + seed — same
          // contract as primary call site; retry semantics unchanged.
          const baseParams: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
            model: getDefaultModel(),
            messages: retryMessages,
            tools: WHITEBOARD_TOOLS,
            tool_choice: 'required',
            temperature: 0, // pinned — was 0.3
            parallel_tool_calls: true,
          };
          // DeepSeek API extension boundary — typed via DeepSeekChatCompletionCreateParams
          // in @caroline/shared; the openai SDK accepts arbitrary passthrough fields.
          const deepSeekExtensions: Partial<DeepSeekChatCompletionCreateParams> = isDeepSeekProvider()
            ? { thinking: { type: 'disabled' as const }, ...(DISTILLER_LLM_SEED !== undefined ? { seed: DISTILLER_LLM_SEED } : {}) }
            : {};
          const params = { ...baseParams, ...deepSeekExtensions } as DeepSeekChatCompletionCreateParams;
          retryResponse = await this.llmClient.chat.completions.create(params);
          llmLatency += Date.now() - retryStart;
          break;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          logger.warn('In-process retry LLM call failed', {
            lobbyId, error: { message: msg },
          });
        }
      }
    }

    // Use retry response if available, otherwise original
    const effectiveResponse = retryResponse || llmResponse;
    const effectiveChoice = effectiveResponse.choices[0]?.message;
    const effectiveToolCalls = effectiveChoice?.tool_calls;

    if (effectiveToolCalls && effectiveToolCalls.length > 0) {
      const parsedCalls = this.parseToolCalls(effectiveToolCalls, lobbyId);

      // --- Pre-validation dedup guard ---
      const dedupedCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
      const rejected = this.rejectedActions.get(lobbyId) || [];

      for (const call of parsedCalls) {
        const argsStr = call.args as Record<string, string | null | undefined>;
        if (call.name === 'create_concept' || call.name === 'create_shape' || call.name === 'create_frame') {
          const text = argsStr.text || (call.name === 'create_frame' ? '' : '');
          const shapeId = argsStr.shapeId || 'unknown';

          if (text && text.trim().length > 0) {
            // Get the whiteboard records from the doc snapshot (before mutations)
            const records = doc.whiteboard?.records ?? {};
            const result = hasNearDuplicate(records, text, 0.6);
            if (result.isDuplicate) {
              // Strip shape: prefix for display
              const displayId = result.existingShapeId?.startsWith('shape:')
                ? result.existingShapeId.slice(6)
                : result.existingShapeId;
              rejected.push({
                tool: call.name,
                shapeId,
                text: text.substring(0, 80),
                reason: `near-duplicate of existing shape [${displayId}] (similarity ${result.similarity.toFixed(2)})`,
                similarShapeId: result.existingShapeId,
              });
              logger.warn('In-process distiller tool call blocked as near-duplicate', {
                lobbyId, tool: call.name, shapeId, existingShapeId: result.existingShapeId,
                similarity: result.similarity.toFixed(2),
              });
              continue; // Drop this call
            }
          }
        } else if (call.name === 'create_arrow') {
          const text = argsStr.text || '';
          const fromId = argsStr.fromId || null;
          const toId = argsStr.toId || null;
          const shapeId = argsStr.shapeId || 'unknown';
          const records = doc.whiteboard?.records ?? {};
          const result = isArrowDuplicate(records, text, fromId, toId);
          if (result.isDuplicate) {
            rejected.push({
              tool: call.name,
              shapeId,
              text: text.substring(0, 80),
              reason: `duplicate arrow — same text, fromId, and toId as existing [${result.existingShapeId?.replace('shape:', '')}]`,
              similarShapeId: result.existingShapeId,
            });
            logger.warn('In-process distiller tool call blocked as duplicate arrow', {
              lobbyId, shapeId, existingArrowId: result.existingShapeId,
            });
            continue;
          }
        }
        dedupedCalls.push(call);
      }

      this.rejectedActions.set(lobbyId, rejected);

      if (dedupedCalls.length > 0) {
        // Direct in-process call (no HTTP/serialization roundtrip)
        const results = dedupedCalls.map(call => {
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
            logger.info('In-process applied distillation updates', {
              lobbyId, callCount: validCalls.length, wasRetry: retryUsed,
            });
            await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
          } catch (err) {
            logger.error('In-process distillation apply failed', {
              lobbyId,
              error: { message: err instanceof Error ? err.message : String(err) },
            });
            // Don't XACK — entries stay in PEL for XAUTOCLAIM reclaim
          }
        } else {
          logger.warn('In-process all tool calls failed validation', {
            lobbyId, wasRetry: retryUsed,
          });
          await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
        }
      } else {
        logger.warn('In-process all tool calls had malformed JSON', {
          lobbyId, wasRetry: retryUsed,
        });
        await this.redisService.ackGroupStream(lobbyId, this.groupName, ...allEntryIds);
      }
    } else {
      if (retryUsed) {
        logger.warn('In-process retry also returned zero tool calls — acknowledging entries', {
          lobbyId, transcriptCount: currentTranscripts.length,
        });
      } else {
        logger.info('In-process LLM chose not to act — no tool calls returned', { lobbyId });
      }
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

  private mergeTranscripts(entries: StreamEntry[]): BufferEntry[] {
    const merged: BufferEntry[] = [];
    for (const entry of entries) {
      if (entry.type !== 'transcript') continue;
      // utteranceId from stream entry (propagated from audio-worker through Redis)
      const uid = entry.utteranceId || `${entry.userId}:${entry.timestamp}`;
      const prev = merged[merged.length - 1];
      if (prev && prev.userId === entry.userId) {
        prev.content = prev.content + ' ' + entry.content;
        prev.timestamp = entry.timestamp;
        prev.utteranceIds.push(uid);
      } else {
        merged.push({ userId: entry.userId, content: entry.content, timestamp: entry.timestamp, utteranceIds: [uid] });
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
