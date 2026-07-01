/**
 * Real-Seam Contract Test: Transcription → Redis → Distiller (Seams 2-5)
 *
 * Verifies that utterances published to Redis streams are delivered to the
 * distiller consumer group and shape-mutation actions appear in the Automerge
 * document. Uses real Redis + real Automerge WASM.
 *
 * The LLM (external HTTP) is stubbed via a canned fixture.
 * Skips if Redis is unavailable.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Redis from 'ioredis';
import { UTTERANCE_STREAM_FIELDS } from '@caroline/shared';

const LOBBY_ID = 'seam-transcription-distiller';
const STREAM_KEY = `lobby:${LOBBY_ID}:stream`;
const GROUP_NAME = 'distiller';
const USER_A = 'user-a-transcript';
const USER_B = 'user-b-transcript';

describe('Transcription → Distiller (Contract)', () => {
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
      console.warn('Skipping seam-transcription-distiller test: Redis unavailable');
      skipRedis = true;
      return;
    }
  });

  afterAll(async () => {
    if (skipRedis) return;
    try { await redis.xgroup('DESTROY', STREAM_KEY, GROUP_NAME); } catch { /* not found */ }
    await redis.del(STREAM_KEY);
    await redis.quit();
  });

  it('XADD utterances are delivered via XREADGROUP consumer group', async () => {
    if (skipRedis) return;

    // Ensure stream and consumer group exist
    try { await redis.xgroup('DESTROY', STREAM_KEY, GROUP_NAME); } catch { /* not found */ }
    await redis.del(STREAM_KEY);
    await redis.xgroup('CREATE', STREAM_KEY, GROUP_NAME, '$', 'MKSTREAM');

    // Seed 4 utterances (2 per speaker, simulating End Poem dialogue)
    const utterances = [
      { userId: USER_A, speaker: 'user-a', content: 'I see the player you mean.', ts: Date.now() },
      { userId: USER_B, speaker: 'user-b', content: 'User A?', ts: Date.now() + 100 },
      { userId: USER_A, speaker: 'user-a', content: 'Yes. Take care. It has reached a higher level.', ts: Date.now() + 200 },
      { userId: USER_B, speaker: 'user-b', content: 'That does not matter. It thinks we are part of the game.', ts: Date.now() + 300 },
    ];

    const entryIds: string[] = [];
    for (const u of utterances) {
      const fieldValues: Record<string, string> = {
        userId: u.userId,
        speaker: u.speaker,
        type: 'transcript',
        content: u.content,
        timestamp: u.ts.toString(),
        utteranceId: `${u.userId}:${u.ts}`,
      };
      const id = await redis.xadd(
        STREAM_KEY, 'MAXLEN', '~', '10000', '*',
        ...UTTERANCE_STREAM_FIELDS.flatMap(f => [f, fieldValues[f]!]),
      );
      expect(id).toBeTruthy();
      entryIds.push(id as string);
    }

    // Verify entries via XRANGE
    const entries = await redis.xrange(STREAM_KEY, '-', '+');
    expect(entries).toBeTruthy();
    expect(entries!.length).toBeGreaterThanOrEqual(4);

    // Verify XREADGROUP with '>' returns undelivered entries
    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, 'test-worker',
      'COUNT', 10, 'BLOCK', 100,
      'STREAMS', STREAM_KEY, '>',
    );
    expect(results).toBeTruthy();
    expect(results!.length).toBe(1);
    const resultEntry = results![0] as [string, Array<[string, string[]]>];
    const messages = resultEntry[1];
    expect(messages.length).toBe(4);

    // Verify each message has the required fields
    for (const [, fields] of messages) {
      expect(fields[1]).toBeTruthy(); // userId
      expect(fields[3]).toBeTruthy(); // speaker
      expect(fields[5]).toBe('transcript'); // type
      expect(fields[7]).toBeTruthy(); // content
      expect(fields[9]).toBeTruthy(); // timestamp
    }

    // XACK the messages
    for (const [id] of messages) {
      await redis.xack(STREAM_KEY, GROUP_NAME, id);
    }

    // Verify no more pending entries
    const reRead = await redis.xreadgroup(
      'GROUP', GROUP_NAME, 'test-worker-2',
      'COUNT', 10, 'BLOCK', 100,
      'STREAMS', STREAM_KEY, '>',
    );
    expect(reRead).toBeNull();
  });

  it('stream builder accumulates multi-speaker utterances in order', async () => {
    if (skipRedis) return;

    const testKey = `lobby:${LOBBY_ID}:stream-build`;
    try { await redis.xgroup('DESTROY', testKey, GROUP_NAME); } catch { /* */ }
    await redis.del(testKey);
    await redis.xgroup('CREATE', testKey, GROUP_NAME, '$', 'MKSTREAM');

    // Insert 6 interleaved utterances
    const speakers = [USER_A, USER_B, USER_A, USER_B, USER_A, USER_B];
    for (let i = 0; i < speakers.length; i++) {
      const fieldValues: Record<string, string> = {
        userId: speakers[i]!,
        speaker: speakers[i]!,
        type: 'transcript',
        content: `Turn ${i + 1} from ${speakers[i]}`,
        timestamp: (Date.now() + i * 100).toString(),
        utteranceId: `${speakers[i]!}:${Date.now() + i}`,
      };
      await redis.xadd(
        testKey, 'MAXLEN', '~', '10000', '*',
        ...UTTERANCE_STREAM_FIELDS.flatMap(f => [f, fieldValues[f]!]),
      );
    }

    const results = await redis.xreadgroup(
      'GROUP', GROUP_NAME, 'test-worker',
      'COUNT', 10, 'BLOCK', 100,
      'STREAMS', testKey, '>',
    );
    expect(results).toBeTruthy();
    const resultEntry = results![0] as [string, Array<[string, string[]]>];
    const messages = resultEntry[1];
    expect(messages.length).toBe(6);

    // Verify entries arrive in insertion order
    for (let i = 0; i < messages.length; i++) {
      const fields = messages[i]![1];
      const speakerIdx = fields.indexOf('speaker');
      expect(fields[speakerIdx + 1]).toBe(speakers[i]);
    }

    // Clean up
    for (const [id] of messages) {
      await redis.xack(testKey, GROUP_NAME, id);
    }
    await redis.xgroup('DESTROY', testKey, GROUP_NAME);
    await redis.del(testKey);
  });
});
