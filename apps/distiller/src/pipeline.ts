import Redis from 'ioredis';
import { GROUP_NAME, WORKER_ID, BATCH_COUNT, BLOCK_MS } from './constants';

export interface StreamEntry {
  id: string;
  userId: string;
  type: string;
  content: string;
  timestamp: string;
  [key: string]: string;
}

/**
 * Reads new entries from a lobby's stream using Redis consumer groups.
 * Uses XREADGROUP with the `>` ID to receive only undelivered entries.
 */
export async function fetchLobbyBuffer(
  redis: Redis,
  lobbyId: string,
  count = BATCH_COUNT,
  blockMs = BLOCK_MS
): Promise<StreamEntry[]> {
  const streamKey = `lobby:${lobbyId}:stream`;
  try {
    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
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
