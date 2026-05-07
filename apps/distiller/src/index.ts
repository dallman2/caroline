import './env';
import { logger, WHITEBOARD_TOOLS } from '@caroline/shared';
import { initTracer } from '@caroline/shared/node';
import Redis from 'ioredis';
import type { OpenAI } from 'openai';
import { createLLMClient } from './llm';
import { constructDistillerContext } from './context';
import type { LobbyDoc } from '@caroline/shared';

// Initialize tracing
initTracer('caroline-distiller');

const redis = new Redis(process.env['REDIS_URL'] || 'redis://localhost:6379');
const llmClient = createLLMClient();
const BACKEND_URL = process.env['BACKEND_URL'] || 'http://localhost:4050';
const DISTILLER_PSK = process.env['DISTILLER_PSK'] || 'caroline-internal-secret';

logger.info('Caroline Distiller starting up...', { backendUrl: BACKEND_URL });

const MAX_RETRIES = 3;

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

interface StreamEntry {
  id: string;
  userId: string;
  type: string;
  content: string;
  timestamp: string;
  [key: string]: string;
}

/**
 * Fetches the sliding window of metadata from Redis for a specific lobby.
 */
async function fetchLobbyBuffer(lobbyId: string, lastId: string | null, windowMs = 5 * 60 * 1000): Promise<StreamEntry[]> {
  const streamKey = `lobby:${lobbyId}:stream`;
  const startTime = Date.now() - windowMs;
  
  const startRange = lastId ? `(${lastId}` : startTime.toString();
  const results = await redis.xrange(streamKey, startRange, '+');
  
  return results.map(([id, fields]) => {
    const data: Record<string, string> = { id: id! };
    if (!fields) return data as unknown as StreamEntry;
    for (let i = 0; i < fields.length; i += 2) {
      const key = fields[i];
      const val = fields[i + 1];
      if (key && val) data[key] = val;
    }
    return data as unknown as StreamEntry;
  });
}

interface MergedTranscript extends StreamEntry {
  lastId: string;
}

/**
 * Merges consecutive transcript entries from the same speaker.
 */
function mergeTranscripts(entries: StreamEntry[]): MergedTranscript[] {
  const merged: MergedTranscript[] = [];
  for (const entry of entries) {
    if (entry.type !== 'transcript') continue;
    
    const prev = merged[merged.length - 1];
    if (prev && prev.userId === entry.userId) {
      prev.content = prev.content + ' ' + entry.content;
      prev.timestamp = entry.timestamp;
      prev.lastId = entry.id;
    } else {
      merged.push({ ...entry, lastId: entry.id });
    }
  }
  return merged;
}

/**
 * Main worker loop
 */
async function workerLoop() {
  while (true) {
    try {
      const keys = await redis.keys('lobby:*:stream');
      const lobbyIds = keys.map(k => k.split(':')[1]).filter((id): id is string => !!id);

      for (const lobbyId of lobbyIds) {
        const lastIdKey = `lobby:${lobbyId}:distiller:lastId`;
        const lastId = await redis.get(lastIdKey);

        const buffer = await fetchLobbyBuffer(lobbyId, lastId);
        if (buffer.length === 0) continue;

        const transcripts = mergeTranscripts(buffer);
        if (transcripts.length === 0) {
            // Still update progress if we saw non-transcript entries
            const latestId = buffer[buffer.length - 1]?.id;
            if (latestId) await redis.set(lastIdKey, latestId);
            continue;
        }

        logger.info(`Distilling ${transcripts.length} transcript turns for lobby ${lobbyId}`, { lobbyId });

        const snapshotRes = await fetch(`${BACKEND_URL}/api/v1/internal/distiller/lobby/${lobbyId}/snapshot`, {
          headers: { 'x-distiller-psk': DISTILLER_PSK }
        });

        if (!snapshotRes.ok) {
          logger.error('Failed to fetch lobby snapshot', { status: snapshotRes.status, lobbyId });
          continue;
        }

        const doc = await snapshotRes.json() as LobbyDoc;

        const messages = constructDistillerContext(doc.whiteboard, transcripts);
        
        const response = await llmClient.chat.completions.create({
          model: 'openai/gpt-oss-120b',
          messages,
          tools: WHITEBOARD_TOOLS,
          tool_choice: 'auto',
        });

        const toolCalls = response.choices[0]?.message.tool_calls;
        const newLastId = buffer[buffer.length - 1]?.id;
        const retryKey = `lobby:${lobbyId}:distiller:retries`;

        if (toolCalls && toolCalls.length > 0) {
          const parsedCalls = parseToolCalls(toolCalls, lobbyId);

          if (parsedCalls.length > 0) {
            const distillRes = await fetch(`${BACKEND_URL}/api/v1/internal/distiller/lobby/${lobbyId}/distill`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-distiller-psk': DISTILLER_PSK
              },
              body: JSON.stringify({ toolCalls: parsedCalls })
            });

            if (distillRes.ok) {
              logger.info(`Successfully applied ${parsedCalls.length} distillation updates`, { lobbyId });
              if (newLastId) await redis.set(lastIdKey, newLastId);
              await redis.del(retryKey);
            } else {
              const retries = parseInt(await redis.get(retryKey) || '0', 10) + 1;
              await redis.set(retryKey, retries.toString());
              if (retries >= MAX_RETRIES) {
                logger.error('Dead-lettering failed distillation after max retries', { lobbyId, retries });
                if (newLastId) await redis.set(lastIdKey, newLastId);
                await redis.del(retryKey);
              } else {
                logger.error('Failed to apply distillation updates, will retry', { status: distillRes.status, lobbyId, retries });
              }
            }
          } else {
            // All tool calls had malformed JSON — advance cursor to avoid infinite loop
            if (newLastId) await redis.set(lastIdKey, newLastId);
            await redis.del(retryKey);
          }
        } else {
          // LLM chose not to act — advance cursor
          if (newLastId) await redis.set(lastIdKey, newLastId);
          await redis.del(retryKey);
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
  await redis.quit();
  process.exit(0);
});

workerLoop();
