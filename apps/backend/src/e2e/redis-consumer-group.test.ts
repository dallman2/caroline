/**
 * Real-Seam Contract Test: Redis Consumer Groups — Exactly-Once Delivery
 *
 * Tests the full consumer-group lifecycle with real Redis:
 * XREADGROUP → XACK → XAUTOCLAIM reclaim → Dead-Letter Queue.
 * Skips if Redis is unavailable.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Redis from 'ioredis';

const STREAM_KEY = 'lobby:cg-test:stream';
const GROUP_NAME = 'distiller';
const WORKER_ID = 'cg-test-worker';
const DLQ_KEY = 'lobby:cg-test:dlq';

describe('Redis Consumer Group (E2E Contract)', () => {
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
      console.warn('Skipping consumer-group E2E test: Redis unavailable');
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

  // Reset stream + group before each test for isolation
  beforeEach(async () => {
    if (skipRedis) return;
    // Destroy and recreate the stream + group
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
        'userId', 'user-1',
        'type', 'transcript',
        'content', `Test message ${i}`,
        'timestamp', Date.now().toString(),
      );
      ids.push(id as string);
    }
    return ids;
  }

  it('reads new entries via XREADGROUP and returns only undelivered messages', async () => {
    if (skipRedis) return;

    await seedEntries(3);

    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 10,
      'STREAMS', STREAM_KEY, '>'
    );

    expect(results).toBeTruthy();
    const [, entries] = results![0] as [string, Array<[string, string[]]>];
    expect(entries).toHaveLength(3);

    // Verify message content
    const first = entries[0]![1]!;
    const fieldMap: Record<string, string> = {};
    for (let i = 0; i < first.length; i += 2) {
      fieldMap[first[i]!] = first[i + 1]!;
    }
    expect(fieldMap['userId']).toBe('user-1');
    expect(fieldMap['type']).toBe('transcript');

    // Reading again with `>` should return nothing (all delivered)
    const results2 = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 10,
      'STREAMS', STREAM_KEY, '>'
    );
    expect(results2).toBeNull();
  });

  it('XACK removes entries from PEL; XPENDING reflects pending count', async () => {
    if (skipRedis) return;

    const entryIds = await seedEntries(2);
    expect(entryIds).toHaveLength(2);

    // Read entries (this puts them in PEL)
    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 10,
      'STREAMS', STREAM_KEY, '>'
    );
    expect(results).toBeTruthy();

    // Check XPENDING count
    const pending = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pending[0]).toBe(2);

    // XACK one entry
    const [, entries] = results![0] as [string, Array<[string, string[]]>];
    const firstId = entries[0]![0]!;
    const ackCount = await redis.xack(STREAM_KEY, GROUP_NAME, firstId);
    expect(ackCount).toBe(1);

    // XPENDING should now show 1
    const pending2 = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pending2[0]).toBe(1);

    // XACK the second
    const secondId = entries[1]![0]!;
    const ackCount2 = await redis.xack(STREAM_KEY, GROUP_NAME, secondId);
    expect(ackCount2).toBe(1);

    // XPENDING should now be 0
    const pending3 = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pending3[0]).toBe(0);
  });

  it('reclaims unacked entries via XAUTOCLAIM after idle timeout', async () => {
    if (skipRedis) return;

    await seedEntries(2);

    // Read entries with WORKER_A
    const resultsA = await redis.xreadgroup(
      'GROUP', GROUP_NAME, 'WORKER_A',
      'COUNT', 10,
      'STREAMS', STREAM_KEY, '>'
    );
    expect(resultsA).toBeTruthy();
    const [, entriesA] = resultsA![0] as [string, Array<[string, string[]]>];
    expect(entriesA).toHaveLength(2);

    const consumedIds = entriesA.map(e => e[0]!);

    // Worker A crashes (no XACK). Worker B reclaims with XAUTOCLAIM.
    const reclaimResult = await redis.xautoclaim(
      STREAM_KEY, GROUP_NAME, 'WORKER_B',
      0, '0-0', 'COUNT', 10
    );
    const reclaimed = reclaimResult[1] as Array<[string, string[]]>;
    expect(reclaimed.length).toBeGreaterThanOrEqual(1);

    const reclaimedIds = reclaimed.map(e => e[0]!);
    expect(reclaimedIds.sort()).toEqual(consumedIds.sort());

    // Now XACK reclaimed entries
    await redis.xack(STREAM_KEY, GROUP_NAME, ...reclaimedIds);
    const pending = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pending[0]).toBe(0);
  });

  it('dead-letters after multiple deliveries — delivery count tracked via XPENDING', async () => {
    if (skipRedis) return;

    const entryId = (await seedEntries(1))[0]!;

    // Simulate 4 deliveries (exceeds MAX_DELIVERY_COUNT of 3)
    for (let i = 0; i < 4; i++) {
      if (i === 0) {
        await redis.xreadgroup(
          'GROUP', GROUP_NAME, WORKER_ID,
          'COUNT', 1, 'STREAMS', STREAM_KEY, '>'
        );
      } else {
        await redis.xautoclaim(
          STREAM_KEY, GROUP_NAME, 'WORKER_C',
          0, '0-0', 'COUNT', 1
        );
      }
    }

    // After 4 deliveries, delivery count should be >= 4
    const pendingInfo = await redis.xpending(
      STREAM_KEY, GROUP_NAME, 'IDLE', 0, '-', '+', 10
    );
    const deliveryCount = (pendingInfo[0] as [string, string, number, number] | undefined)?.[3];
    expect(deliveryCount).toBeGreaterThanOrEqual(4);

    // Simulate DLQ: XADD to DLQ and XACK original
    await redis.xadd(DLQ_KEY, 'MAXLEN', '~', 100, '*',
      'originalId', entryId,
      'content', 'dead-lettered'
    );
    await redis.xack(STREAM_KEY, GROUP_NAME, entryId);

    // Verify DLQ has the entry
    const dlqEntries = await redis.xrange(DLQ_KEY, '-', '+');
    expect(dlqEntries.length).toBeGreaterThanOrEqual(1);

    // XPENDING should be 0 again
    const pending = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pending[0]).toBe(0);
  });

  it('exactly-once: back-to-back pipelines do not produce duplicates', async () => {
    if (skipRedis) return;

    // Seed 3 entries
    await seedEntries(3);

    // Pipeline 1: read + ACK
    const results1 = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 10, 'STREAMS', STREAM_KEY, '>'
    );
    const [, entries1] = results1![0] as [string, Array<[string, string[]]>];
    const ids1 = entries1.map(e => e[0]!);
    expect(ids1).toHaveLength(3);
    await redis.xack(STREAM_KEY, GROUP_NAME, ...ids1);

    // XPENDING should be 0
    const pending1 = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pending1[0]).toBe(0);

    // Seed more entries
    const ids2 = await seedEntries(2);

    // Pipeline 2: read but crash (no XACK)
    const results2 = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 10, 'STREAMS', STREAM_KEY, '>'
    );
    const [, entries2] = results2![0] as [string, Array<[string, string[]]>];
    const ids2FromRead = entries2.map(e => e[0]!);
    expect(ids2FromRead.sort()).toEqual(ids2.sort());

    // XPENDING should be 2
    const pending2 = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pending2[0]).toBe(2);

    // Recover: XAUTOCLAIM + XACK
    const reclaimResult = await redis.xautoclaim(
      STREAM_KEY, GROUP_NAME, WORKER_ID,
      0, '0-0', 'COUNT', 10
    );
    const reclaimed = reclaimResult[1] as Array<[string, string[]]>;
    expect(reclaimed.length).toBeGreaterThanOrEqual(1);
    const reclaimedIds = reclaimed.map(e => e[0]!);

    // Verify reclaimed IDs are a subset of originally delivered IDs
    for (const rid of reclaimedIds) {
      expect(ids2FromRead).toContain(rid);
    }

    // Verify no new entries appeared while reclaiming
    const newResults = await redis.xreadgroup(
      'GROUP', GROUP_NAME, WORKER_ID,
      'COUNT', 1, 'BLOCK', 100, 'STREAMS', STREAM_KEY, '>'
    );
    expect(newResults).toBeNull();

    // ACK reclaimed
    await redis.xack(STREAM_KEY, GROUP_NAME, ...reclaimedIds);
    const pending3 = await redis.xpending(STREAM_KEY, GROUP_NAME);
    expect(pending3[0]).toBe(0);
  });
});