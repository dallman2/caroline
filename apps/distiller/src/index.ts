import './env';
import { logger } from '@caroline/shared';
import { WHITEBOARD_TOOLS } from '@caroline/shared/node';
import { initTracer } from '@caroline/shared/node';
import Redis from 'ioredis';
import type { OpenAI } from 'openai';
import { createLLMClient, getDefaultModel, isDeepSeekProvider, type DeepSeekChatCompletionCreateParams } from './llm';
import { constructDistillerContext } from './context';
import type { LobbyDoc } from '@caroline/shared';
import {
  distillerLlmFailures,
  distillerPendingTotal,
} from './metrics';
import { GROUP_NAME, WORKER_ID } from './constants';
import { fetchLobbyBuffer, mergeTranscripts, type StreamEntry } from './pipeline';
import { reclaimStaleEntries, ackEntries, updatePendingGauge } from './retry';
import http from 'http';
import { register } from 'prom-client';
import { monitorEventLoopDelay } from 'perf_hooks';
import { eventLoopLagMs } from './metrics';

const METRICS_PORT = parseInt(process.env['DISTILLER_METRICS_PORT'] || '4070', 10);
const isTestEnv = process.env['VITEST'] === 'true' || process.env['NODE_ENV'] === 'test';

// Initialize tracing
initTracer('caroline-distiller');

const redis = new Redis(process.env['REDIS_URL'] || 'redis://localhost:6379');
const llmClient = createLLMClient();
const BACKEND_URL = process.env['BACKEND_URL'] || 'http://localhost:4050';
const DISTILLER_PSK = (() => {
  const psk = process.env['DISTILLER_PSK'];
  if (!psk) throw new Error('DISTILLER_PSK environment variable is required');
  return psk;
})();

logger.info('Caroline Distiller starting up...', { backendUrl: BACKEND_URL, workerId: WORKER_ID });

// Metrics exposition endpoint (mirrors audio-worker /metrics pattern)
const metricsServer = http.createServer(async (_req, res) => {
  if (_req.url === '/metrics') {
    res.setHeader('Content-Type', register.contentType);
    res.end(await register.metrics());
  } else {
    res.statusCode = 404;
    res.end();
  }
});
if (!isTestEnv) {
  metricsServer.listen(METRICS_PORT, () => {
    logger.info('Distiller metrics endpoint listening', { port: METRICS_PORT });
  });
}

// Event-loop lag monitoring (prometheus)
const elHistogram = monitorEventLoopDelay({ resolution: 20 });
elHistogram.enable();
setInterval(() => {
  eventLoopLagMs.set(elHistogram.percentile(95) / 1e6);
}, 1000).unref();

/**
 * Safely parses tool calls from the LLM response, skipping any with malformed JSON.
 */
export function parseToolCalls(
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
      logger.warn('Skipping malformed tool call arguments', {
        lobbyId,
        name: tc.function.name,
        raw: tc.function.arguments,
      });
    }
  }
  return parsed;
}

// Re-exported from pipeline.ts and retry.ts for backward compatibility
export { fetchLobbyBuffer, mergeTranscripts, type StreamEntry, type MergedTranscript } from './pipeline';
export { reclaimStaleEntries, ackEntries, updatePendingGauge } from './retry';

/**
 * POSTs parsed tool calls to the backend distill endpoint.
 * On success: XACKs all processed stream entries.
 * On failure: does NOT XACK — entries stay in PEL for XAUTOCLAIM reclaim.
 */
export async function applyDistillationBatch(
  redis: Redis,
  lobbyId: string,
  parsedCalls: Array<{ name: string; args: Record<string, unknown> }>,
  entryIds: string[],
  backendUrl: string,
  psk: string
): Promise<void> {
  const distillRes = await fetch(`${backendUrl}/api/v1/internal/distiller/lobby/${lobbyId}/distill`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-distiller-psk': psk
    },
    body: JSON.stringify({ toolCalls: parsedCalls })
  });

  if (distillRes.ok) {
    logger.info(`Successfully applied ${parsedCalls.length} distillation updates`, { lobbyId });
    await ackEntries(redis, lobbyId, entryIds);
  } else {
    const body = await distillRes.text();
    logger.error('Failed to apply distillation updates', {
      lobbyId,
      status: distillRes.status,
      requestBody: JSON.stringify(parsedCalls).slice(0, 2000),
      responseBody: body.slice(0, 2000),
    });
    // Don't XACK — entries stay in PEL and will be reclaimed by XAUTOCLAIM
    // after XAUTOCLAIM_IDLE_MS. Delivery count will increase on each reclaim.
  }
}
async function workerLoop() {
  while (true) {
    try {
      const lobbyIds = await redis.smembers('distiller:active-lobbies');

      // Sort by recency: query each stream's last entry timestamp, process newest first.
      const lobbyRecency: Array<{ lobbyId: string; lastMs: number }> = [];
      for (const lobbyId of lobbyIds) {
        const latest = await redis.xrevrange(`lobby:${lobbyId}:stream`, '+', '-', 'COUNT', 1);
        const lastMs = latest.length > 0 ? parseInt(latest[0]![0]!.split('-')[0]!, 10) : 0;
        lobbyRecency.push({ lobbyId, lastMs });
      }
      lobbyRecency.sort((a, b) => b.lastMs - a.lastMs);

      for (const { lobbyId } of lobbyRecency) {
        // Reclaim stale (unacked) entries first — these are from prior failures
        const reclaimed = await reclaimStaleEntries(redis, lobbyId);

        // Read new undelivered entries via consumer group
        const newBuffer = await fetchLobbyBuffer(redis, lobbyId);

        // Combine reclaimed and new entries, using a Set to deduplicate by ID
        const seenIds = new Set<string>();
        const combined: StreamEntry[] = [];
        for (const entry of [...reclaimed, ...newBuffer]) {
          if (!seenIds.has(entry.id)) {
            seenIds.add(entry.id);
            combined.push(entry);
          }
        }

        if (combined.length === 0) {
          // Still update pending gauge even when idle
          await updatePendingGauge(redis, lobbyId);
          continue;
        }

        const allEntryIds = combined.map(e => e.id);
        const transcripts = mergeTranscripts(combined);
        if (transcripts.length === 0) {
          // No transcript entries — ACK non-transcript entries and continue
          await ackEntries(redis, lobbyId, allEntryIds);
          continue;
        }

        logger.info(`Distilling ${transcripts.length} transcript turns for lobby ${lobbyId}`, { lobbyId });

        const snapshotRes = await fetch(`${BACKEND_URL}/api/v1/internal/distiller/lobby/${lobbyId}/snapshot`, {
          headers: { 'x-distiller-psk': DISTILLER_PSK }
        });

        if (!snapshotRes.ok) {
          if (snapshotRes.status === 404) {
            logger.info('Lobby no longer exists, cleaning up stale keys', { lobbyId });
            try {
              await redis.xgroup('DESTROY', `lobby:${lobbyId}:stream`, GROUP_NAME);
            } catch { /* group may not exist */ }
            const staleKeys = await redis.keys(`lobby:${lobbyId}:*`);
            if (staleKeys.length > 0) await redis.del(...staleKeys);
            await redis.srem('distiller:active-lobbies', lobbyId);
            // Remove pending gauge for this lobby
            distillerPendingTotal.remove({ lobby_id: lobbyId });
          } else {
            logger.error('Failed to fetch lobby snapshot', { status: snapshotRes.status, lobbyId });
          }
          continue;
        }

        const doc = await snapshotRes.json() as LobbyDoc;

        const messages = constructDistillerContext(doc.whiteboard, transcripts);
        logger.debug('Constructed distiller context', { lobbyId, messageCount: messages.length, transcriptCount: transcripts.length });

        const hasTranscriptContent = transcripts.length > 0;

        // LLM call with retry (max 2 attempts, distinct from consumer-group delivery retries)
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
            llmResponse = await llmClient.chat.completions.create(params);
            llmLatency = Date.now() - llmStartTime;
            break;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            llmError = msg;
            distillerLlmFailures.inc({ reason: 'api_call' });
            if (llmAttempt < LLM_MAX_RETRIES) {
              const backoff = 1000 * Math.pow(2, llmAttempt);
              logger.warn('LLM call failed, retrying', {
                lobbyId,
                attempt: llmAttempt + 1,
                maxRetries: LLM_MAX_RETRIES,
                delayMs: backoff,
                error: { message: msg },
              });
              await new Promise(resolve => setTimeout(resolve, backoff));
            } else {
              logger.error('LLM call failed after max retries', {
                lobbyId,
                attempts: llmAttempt + 1,
                error: { message: msg },
              });
            }
          }
        }

        if (!llmResponse) {
          logger.warn('Skipping distillation — LLM call failed', { lobbyId, error: { message: llmError || 'unknown LLM error' } });
          // Don't XACK — entries stay in PEL for future reclaim
          continue;
        }

        const choice = llmResponse.choices[0]?.message;
        logger.info('LLM response received', {
          lobbyId,
          latencyMs: llmLatency,
          model: llmResponse.model || 'unknown',
          finishReason: choice?.refusal ? 'refusal' : (choice?.tool_calls?.length ? 'tool_calls' : 'stop'),
          usage: llmResponse.usage ? {
            prompt: llmResponse.usage.prompt_tokens,
            completion: llmResponse.usage.completion_tokens,
            total: llmResponse.usage.total_tokens,
          } : undefined,
        });

        const toolCalls = llmResponse.choices[0]?.message.tool_calls;
        if (toolCalls && toolCalls.length > 0) {
          logger.info('LLM returned tool calls', {
            lobbyId,
            count: toolCalls.length,
            tools: toolCalls
              .filter(tc => tc.type === 'function')
              .map(tc => ({ name: tc.function?.name, args: tc.function?.arguments })),
          });
        }

        if (toolCalls && toolCalls.length > 0) {
          const parsedCalls = parseToolCalls(toolCalls, lobbyId);

          // Quality metrics: validate and log per-cycle stats
          const metrics = {
            total: parsedCalls.length,
            creates: 0,
            updates: 0,
            deletes: 0,
            shapeTypes: {} as Record<string, number>,
            intentsFilled: 0,
          };

          for (const call of parsedCalls) {
            if (call.name === 'create_shape' || call.name === 'create_concept' || call.name === 'create_arrow' || call.name === 'create_frame') {
              metrics.creates++;
              if (call.args && typeof call.args === 'object') {
                const shape = (call.args as Record<string, unknown>).shape;
                const flatType = (call.args as Record<string, unknown>)._type;
                if (call.name === 'create_shape' && shape && typeof shape === 'object') {
                  const st = (shape as Record<string, unknown>)._type as string | undefined;
                  if (st) metrics.shapeTypes[st] = (metrics.shapeTypes[st] || 0) + 1;
                } else if (call.name === 'create_concept' && flatType) {
                  metrics.shapeTypes[flatType as string] = (metrics.shapeTypes[flatType as string] || 0) + 1;
                } else if (call.name === 'create_arrow') {
                  metrics.shapeTypes['arrow'] = (metrics.shapeTypes['arrow'] || 0) + 1;
                } else if (call.name === 'create_frame') {
                  metrics.shapeTypes['frame'] = (metrics.shapeTypes['frame'] || 0) + 1;
                }
              }
            } else if (call.name === 'update_shape') {
              metrics.updates++;
            } else if (call.name === 'delete_shape') {
              metrics.deletes++;
            }

            if (call.args && typeof call.args === 'object' && typeof (call.args as Record<string, unknown>).intent === 'string') {
              const intent = (call.args as Record<string, unknown>).intent as string;
              if (intent.length > 0) metrics.intentsFilled++;
            }
          }

          logger.info('Distiller cycle quality metrics', {
            lobbyId,
            metrics: {
              ...metrics,
              intentFillRate: metrics.total > 0 ? (metrics.intentsFilled / metrics.total) : 0,
            },
          });

          if (parsedCalls.length > 0) {
            logger.info('Dispatching parsed tool calls to backend', {
              lobbyId,
              count: parsedCalls.length,
              calls: parsedCalls.map(c => ({ name: c.name, args: c.args })),
            });
            await applyDistillationBatch(redis, lobbyId, parsedCalls, allEntryIds, BACKEND_URL, DISTILLER_PSK);
          } else {
            logger.warn('All tool calls had malformed JSON', { lobbyId });
            await ackEntries(redis, lobbyId, allEntryIds);
          }
        } else {
          logger.info('LLM chose not to act — no tool calls returned', { lobbyId });
          await ackEntries(redis, lobbyId, allEntryIds);
        }
      }

      await new Promise(resolve => setTimeout(resolve, 15000));
    } catch (error) {
      logger.error('Error in distiller worker loop', { error: error as Error });
      await new Promise(resolve => setTimeout(resolve, 20000));
    }
  }
}

process.on('SIGTERM', async () => {
  logger.info('Shutting down distiller...');
  metricsServer.close();
  await redis.quit();
  process.exit(0);
});

if (!isTestEnv) {
  workerLoop();
}
