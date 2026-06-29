import type Redis from 'ioredis';
import { logger } from '../observability/logger';
import type { OpenAI } from 'openai';

export interface StreamEntry {
  id: string;
  userId: string;
  type: string;
  content: string;
  timestamp: string;
  [key: string]: string;
}

const GROUP_NAME = 'distiller';
const DEFAULT_BATCH_COUNT = 100;
const DEFAULT_BLOCK_MS = 5000;

/**
 * Reads new entries from a lobby's stream using Redis consumer groups.
 * Uses XREADGROUP with the `>` ID to receive only undelivered entries.
 */
export async function fetchLobbyBuffer(
  redis: Redis,
  lobbyId: string,
  workerId?: string,
  count = DEFAULT_BATCH_COUNT,
  blockMs = DEFAULT_BLOCK_MS
): Promise<StreamEntry[]> {
  const streamKey = `lobby:${lobbyId}:stream`;
  try {
    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, workerId || 'distiller-shared',
      'COUNT', count,
      'BLOCK', blockMs,
      'STREAMS', streamKey, '>'
    );
    if (!results || results.length === 0) return [];

    const [, entries] = results[0] as [string, Array<[string, string[]]>];
    return entries.map(([id, fields]) => {
      const data: Record<string, string> = { id };
      for (let i = 0; i < fields.length; i += 2) {
        const key = fields[i];
        const val = fields[i + 1];
        if (key && val) data[key] = val;
      }
      return data as StreamEntry;
    });
  } catch {
    return [];
  }
}

export interface MergedTranscript extends StreamEntry {
  endId: string;
}

/**
 * Merges consecutive transcript entries from the same speaker.
 */
export function mergeTranscripts(entries: StreamEntry[]): MergedTranscript[] {
  const merged: MergedTranscript[] = [];
  for (const entry of entries) {
    if (entry.type !== 'transcript') continue;

    const prev = merged[merged.length - 1];
    if (prev && prev.userId === entry.userId) {
      prev.content = prev.content + ' ' + entry.content;
      prev.timestamp = entry.timestamp;
      prev.endId = entry.id;
    } else {
      merged.push({ ...entry, endId: entry.id });
    }
  }
  return merged;
}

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
