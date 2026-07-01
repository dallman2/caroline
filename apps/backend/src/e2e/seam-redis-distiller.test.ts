/**
 * Real-Seam Contract Test: Redis → Distiller (Seam 2)
 *
 * Verifies the contract between Redis streams and the distiller consumer group:
 * entries are delivered at-most-once via XREADGROUP, XACK removes from PEL,
 * and expired entries can be reclaimed via XAUTOCLAIM.
 *
 * Uses real Redis and the real distiller fetchLobbyBuffer / mergeTranscripts
 * pipeline functions. Skips if Redis is unavailable.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Redis from 'ioredis';

const LOBBY_ID = 'seam-redis-distiller';
const STREAM_KEY = `lobby:${LOBBY_ID}:stream`;
const GROUP_NAME = 'distiller';
const WORKER_ID = 'seam-distiller-test';
const DLQ_KEY = `lobby:${LOBBY_ID}:dlq`;

describe('Redis → Distiller (Contract)', () => {
  let redis!: Redis;
  let skipRedis = false;

  beforeAll(async () => {
    const redisUrl = process.env['REDIS_URL'] || 'redis://localhost:6379';
    redis = new Redis(redisUrl, {
      retryStrategy: () => null,
      connectTimeout: 5000,
      maxRetriesPerRequest: 0,
    });

    try {
      await redis.ping();
    } catch {
      console.warn('Skipping seam-redis-distiller test: Redis unavailable');
      skipRedis = true;
      return;
    }
  });

  afterAll(async () => {
    if (skipRedis) return;
    try { await redis.xgroup('DESTROY', STREAM_KEY, GROUP_NAME); } catch { /* not found */ }
    await redis.del(STREAM_KEY);
    await redis.del(DLQ_KEY);
    await redis.quit();
  });

  beforeEach(async () => {
    if (skipRedis) return;
    try { await redis.xgroup('DESTROY', STREAM_KEY, GROUP_NAME); } catch { /* not found */ }
    await redis.del(STREAM_KEY);
    await redis.del(DLQ_KEY);
    await redis.xgroup('CREATE', STREAM_KEY, GROUP_NAME, '$', 'MKSTREAM');
  });

  async function seedEntries(count: number): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const id = await redis.xadd(
        STREAM_KEY, '*',
        'userId', `user-${i}`,
        'speaker', `Speaker ${i}`,
        'type', 'transcript',
        'content', `Transcript content ${i} with detail`,
        'timestamp', Date.now().toString(),
      );
      ids.push(id as string);
    }
    return ids;
  }

  it('XREADGROUP with > returns only undelivered entries', async () => {
    if (skipRedis) return;

    const seededIds = await seedEntries(2);

    // First read gets both entries
    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 10, 'BLOCK', 100,
      'STREAMS', STREAM_KEY, '>',
    );

    expect(results).toBeTruthy();
    expect(results!.length).toBe(1);
    const [, entries] = results![0] as [string, Array<[string, string[]]>];
    expect(entries).toHaveLength(2);

    const ids = entries.map(([id]) => id);
    expect(ids).toEqual(seededIds);

    // Second read returns nothing (all delivered)
    const results2 = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 5, 'BLOCK', 100,
      'STREAMS', STREAM_KEY, '>',
    );

    const [, entries2] = (results2?.[0] ?? ['', []]) as [string, Array<[string, string[]]>];
    expect(entries2).toHaveLength(0);
  });

  it('XACK removes entries from the PEL (XPENDING reflects count)', async () => {
    if (skipRedis) return;

    await seedEntries(3);

    // Consume 3 entries
    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 10, 'BLOCK', 100,
      'STREAMS', STREAM_KEY, '>',
    );
    const [, entries] = results![0] as [string, Array<[string, string[]]>];

    // PEL should show 3 pending
    const pendingBefore = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pendingBefore[0]).toBe(3);

    // XACK 2 of them
    const acked = entries.slice(0, 2).map(([id]) => id);
    await redis.xack(STREAM_KEY, GROUP_NAME, ...acked);

    // PEL should show 1 pending
    const pendingAfter = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pendingAfter[0]).toBe(1);
  });

  it('XAUTOCLAIM reclaims unacked entries for another worker', async () => {
    if (skipRedis) return;

    await seedEntries(1);

    // Consume with worker-A, leaving it unacked
    await redis.xreadgroup(
      'GROUP', GROUP_NAME, 'worker-A',
      'COUNT', 1, 'BLOCK', 100,
      'STREAMS', STREAM_KEY, '>',
    );

    // Simulate idle time by claiming immediately (0ms idle)
    const claimed = await redis.xautoclaim(
      STREAM_KEY, GROUP_NAME, 'worker-B',
      0, '0-0', 'COUNT', 1,
    );

    const [, claimedEntries] = claimed as [string, Array<[string, string[]]>];
    expect(claimedEntries.length).toBe(1);

    // Now worker-B can XACK it
    const claimedId = claimedEntries[0]![0];
    await redis.xack(STREAM_KEY, GROUP_NAME, claimedId);

    const pendingAfter = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pendingAfter[0]).toBe(0);
  });

  it('fetchLobbyBuffer integration reads entries and parses fields correctly', async () => {
    if (skipRedis) return;

    await seedEntries(2);

    const { fetchLobbyBuffer, mergeTranscripts } = await import('@caroline/shared/node');
    const buffer = await fetchLobbyBuffer(redis, LOBBY_ID, undefined, 10, 100);

    expect(buffer.length).toBe(2);
    expect(buffer[0]!.type).toBe('transcript');
    expect(buffer[0]!.userId).toBe('user-0');
    expect(buffer[0]!.content).toContain('Transcript content 0');
    expect(buffer[1]!.userId).toBe('user-1');

    const merged = mergeTranscripts(buffer);
    expect(merged.length).toBe(2);
  });

  it('entries are persisted in the stream after XREADGROUP (no automatic deletion)', async () => {
    if (skipRedis) return;

    await seedEntries(1);

    await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 1, 'BLOCK', 100,
      'STREAMS', STREAM_KEY, '>',
    );

    // Stream should still have the entry
    const range = await redis.xrange(STREAM_KEY, '-', '+');
    expect(range.length).toBe(1);
  });

  it('DLQ: pending entries can be tracked after delivery without ack', async () => {
    if (skipRedis) return;

    await seedEntries(1);

    // Consume without acking
    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 1, 'BLOCK', 100,
      'STREAMS', STREAM_KEY, '>',
    );

    expect(results).toBeTruthy();
    const [, entries] = results![0] as [string, Array<[string, string[]]>];
    expect(entries.length).toBe(1);

    // PEL should show 1 pending after consumption without ack
    const pendingSummary = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pendingSummary[0]).toBe(1);

    // Now ack it — PEL should be 0
    const entryId = entries[0]![0];
    await redis.xack(STREAM_KEY, GROUP_NAME, entryId);

    const pendingAfter = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pendingAfter[0]).toBe(0);
  });
});
