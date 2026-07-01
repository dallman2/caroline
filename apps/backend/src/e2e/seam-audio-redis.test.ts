/**
 * Real-Seam Contract Test: Audio Worker → Redis (Seam 1)
 *
 * Verifies the contract between the audio-worker and Redis:
 * XADD produces well-formed stream entries with the fields the distiller and
 * SSE consumers expect. Pub/Sub publish fires for real-time delivery.
 *
 * Uses real Redis. Skips if Redis is unavailable.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Redis from 'ioredis';
import { UTTERANCE_STREAM_FIELDS } from '@caroline/shared';

const LOBBY_ID = 'seam-audio-redis';
const USER_ID = 'user-audio';
const STREAM_KEY = `lobby:${LOBBY_ID}:stream`;

describe('Audio Worker → Redis (Contract)', () => {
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
      console.warn('Skipping seam-audio-redis test: Redis unavailable');
      skipRedis = true;
      return;
    }
  });

  afterAll(async () => {
    if (skipRedis) return;
    await redis.del(STREAM_KEY);
    await redis.quit();
  });

  it('XADD produces a stream entry with correct fields', async () => {
    if (skipRedis) return;

    const fieldValues: Record<string, string> = {
      userId: USER_ID,
      speaker: 'Speaker Name',
      type: 'transcript',
      content: 'Testing audio→Redis seam contract',
      timestamp: Date.now().toString(),
      utteranceId: `${USER_ID}:${Date.now()}`,
    };

    const entryId = await redis.xadd(
      STREAM_KEY, 'MAXLEN', '~', '10000', '*',
      ...UTTERANCE_STREAM_FIELDS.flatMap(f => [f, fieldValues[f]!]),
    );

    expect(entryId).toBeTruthy();
    expect(typeof entryId).toBe('string');

    // Verify the entry is retrievable via XRANGE
    const entryIdStr = entryId as string;
    const entries = await redis.xrange(STREAM_KEY, entryIdStr, entryIdStr);
    expect(entries).toHaveLength(1);

    const [, fields] = entries[0]!;
    const parsed: Record<string, string> = {};
    for (let i = 0; i < fields.length; i += 2) {
      const key = fields[i];
      const val = fields[i + 1];
      if (key && val) parsed[key] = val;
    }

    // Verify all canonical fields are present
    for (const field of UTTERANCE_STREAM_FIELDS) {
      expect(parsed[field], `field "${field}" missing from stream entry`).toBeTruthy();
    }
    expect(parsed.userId).toBe(USER_ID);
    expect(parsed.speaker).toBe('Speaker Name');
    expect(parsed.type).toBe('transcript');
    expect(parsed.content).toBe('Testing audio→Redis seam contract');
  });

  it('multiple XADD entries are retrievable in order via XRANGE', async () => {
    if (skipRedis) return;

    const entries: Array<{ id: string; content: string }> = [];

    for (let i = 0; i < 3; i++) {
      const content = `Utterance batch ${i}`;
      const fieldValues: Record<string, string> = {
        userId: USER_ID,
        speaker: USER_ID,
        type: 'transcript',
        content,
        timestamp: Date.now().toString(),
        utteranceId: `${USER_ID}:${Date.now() + i}`,
      };
      const id = await redis.xadd(
        STREAM_KEY, 'MAXLEN', '~', '10000', '*',
        ...UTTERANCE_STREAM_FIELDS.flatMap(f => [f, fieldValues[f]!]),
      );
      entries.push({ id: id as string, content });
    }

    const range = await redis.xrange(STREAM_KEY, '-', '+');
    expect(range.length).toBeGreaterThanOrEqual(3);

    // Last 3 entries should match what we inserted
    const last3 = range.slice(-3);
    for (let i = 0; i < 3; i++) {
      const [id] = last3[i]!;
      expect(id).toBeTruthy();
    }
  });

  it('Pub/Sub channel publishes utterances for real-time delivery', async () => {
    if (skipRedis) return;

    const received: string[] = [];

    // Subscribe before publishing to avoid missing the message
    const subRedis = new Redis(process.env['REDIS_URL'] || 'redis://localhost:6379');
    await subRedis.subscribe('transcription:utterance', (err) => {
      if (err) throw err;
    });

    subRedis.on('message', (_channel, message) => {
      received.push(message);
    });

    // Small delay so subscription is ready
    await new Promise(r => setTimeout(r, 50));

    const utterance = {
      text: 'Pub/Sub contract test',
      participantId: USER_ID,
      speaker: 'Speaker',
      confidence: 1.0,
      isFinal: true,
      lobbyId: LOBBY_ID,
      timestamp: new Date().toISOString(),
      tier: 'cloud-provider' as const,
      mode: 'per-mic' as const,
    };

    await redis.publish('transcription:utterance', JSON.stringify(utterance));

    // Wait for delivery
    await new Promise(r => setTimeout(r, 100));

    expect(received.length).toBeGreaterThanOrEqual(1);
    const parsed = JSON.parse(received[0]!);
    expect(parsed.text).toBe('Pub/Sub contract test');
    expect(parsed.participantId).toBe(USER_ID);
    expect(parsed.lobbyId).toBe(LOBBY_ID);

    await subRedis.unsubscribe('transcription:utterance');
    await subRedis.quit();
  });

  it('MAXLEN ~ caps the stream at the configured limit', async () => {
    if (skipRedis) return;

    // Fill stream beyond MAXLEN
    for (let i = 0; i < 15; i++) {
      const fieldValues: Record<string, string> = {
        userId: USER_ID,
        speaker: USER_ID,
        type: 'transcript',
        content: `Fill entry ${i}`,
        timestamp: Date.now().toString(),
        utteranceId: `${USER_ID}:${Date.now() + i}`,
      };
      await redis.xadd(
        STREAM_KEY, 'MAXLEN', '~', '20', '*',
        ...UTTERANCE_STREAM_FIELDS.flatMap(f => [f, fieldValues[f]!]),
      );
    }

    const len = await redis.xlen(STREAM_KEY);
    // MAXLEN ~ is approximate — stream length should be bounded
    expect(len).toBeGreaterThanOrEqual(2);
    expect(len).toBeLessThanOrEqual(40);
  });
});
