import { logger } from '@caroline/shared';
import Redis from 'ioredis';
import { GROUP_NAME, WORKER_ID, XAUTOCLAIM_IDLE_MS, MAX_DELIVERY_COUNT, BATCH_COUNT } from './constants';
import { distillerPendingTotal, distillerReclaimedTotal, distillerDlqTotal } from './metrics';
import type { StreamEntry } from './pipeline';

/**
 * Reclaims stale (unacknowledged) entries from the consumer group via XAUTOCLAIM.
 * Returns entries with their delivery count. Entries exceeding MAX_DELIVERY_COUNT
 * are dead-lettered and XACKed automatically.
 */
export async function reclaimStaleEntries(redis: Redis, lobbyId: string): Promise<StreamEntry[]> {
  const streamKey = `lobby:${lobbyId}:stream`;
  const claimedEntries: StreamEntry[] = [];

  try {
    const results = await redis.xautoclaim(
      streamKey, GROUP_NAME, WORKER_ID,
      XAUTOCLAIM_IDLE_MS, '0-0',
      'COUNT', BATCH_COUNT
    ) as [string, Array<[string, string[]]>, string[]];

    const entries = results[1];
    if (!entries || entries.length === 0) return [];

    for (const [id, fields] of entries) {
      let deliveryCount = 1;
      try {
        const pendingInfo = await redis.xpending(
          streamKey, GROUP_NAME, 'IDLE', 0, id, id, 1
        );
        deliveryCount = (pendingInfo[0] as [string, string, number, number] | undefined)?.[3] ?? 1;
      } catch {
        // Best-effort; default to 1
      }

      const data: Record<string, string> = { id };
      for (let i = 0; i < fields.length; i += 2) {
        const key = fields[i];
        const val = fields[i + 1];
        if (key && val) data[key] = val;
      }

      if (deliveryCount > MAX_DELIVERY_COUNT) {
        const dlqKey = `lobby:${lobbyId}:dlq`;
        await redis.xadd(dlqKey, 'MAXLEN', '~', 10000, '*',
          'originalId', id,
          'userId', data.userId || '',
          'type', data.type || '',
          'content', data.content || '',
          'timestamp', data.timestamp || ''
        );
        await redis.xack(streamKey, GROUP_NAME, id);
        distillerDlqTotal.inc({ lobby_id: lobbyId });
        logger.warn('Dead-lettered entry after max delivery attempts', {
          lobbyId,
          entryId: id,
          deliveryCount,
        });
      } else {
        distillerReclaimedTotal.inc();
        claimedEntries.push(data as StreamEntry);
      }
    }
  } catch {
    // Best-effort reclaim
  }

  return claimedEntries;
}

/**
 * ACKs processed entries in the consumer group and updates pending gauge.
 */
export async function ackEntries(redis: Redis, lobbyId: string, entryIds: string[]): Promise<void> {
  if (entryIds.length === 0) return;
  const streamKey = `lobby:${lobbyId}:stream`;
  try {
    await redis.xack(streamKey, GROUP_NAME, ...entryIds);
    await updatePendingGauge(redis, lobbyId);
  } catch (err) {
    logger.warn('Failed to XACK entries', { lobbyId, entryIds, error: { message: String(err) } });
  }
}

/**
 * Updates the distiller_pending_total gauge from XPENDING.
 */
export async function updatePendingGauge(redis: Redis, lobbyId: string): Promise<void> {
  try {
    const streamKey = `lobby:${lobbyId}:stream`;
    const pending = await redis.xpending(streamKey, GROUP_NAME);
    const count = pending?.[0] ?? 0;
    if (typeof count === 'number') {
      distillerPendingTotal.set({ lobby_id: lobbyId }, count);
    }
  } catch {
    // Best-effort
  }
}
