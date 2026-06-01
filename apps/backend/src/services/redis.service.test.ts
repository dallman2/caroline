import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RedisService, AmbientMetadata } from './redis.service';
import Redis from 'ioredis-mock';

describe('RedisService', () => {
  let redisService: RedisService;
  let mockRedis: InstanceType<typeof Redis>;

  const TEST_LOBBY_ID = 'test-lobby';
  const TEST_USER_ID = 'user-123';

  beforeEach(async () => {
    mockRedis = new Redis();
    await mockRedis.flushall();
    redisService = new RedisService(mockRedis);
  });

  afterEach(async () => {
    await redisService.close();
  });

  describe('appendToStream & getBufferFragment', () => {
    it('should append metadata and retrieve it', async () => {
      const data: AmbientMetadata = {
        userId: TEST_USER_ID,
        lobbyId: TEST_LOBBY_ID,
        type: 'transcript',
        content: 'Hello world',
        timestamp: new Date().toISOString(),
      };

      const id = await redisService.appendToStream(TEST_LOBBY_ID, data);
      expect(id).toBeDefined();

      const buffer = await redisService.getBufferFragment(TEST_LOBBY_ID, 1);
      expect(buffer).toHaveLength(1);
      expect(buffer[0]!.content).toBe('Hello world');
      expect(buffer[0]!.userId).toBe(TEST_USER_ID);
    });

    it('should retrieve a fragment of metadata', async () => {
      const data1: AmbientMetadata = {
        userId: TEST_USER_ID,
        lobbyId: TEST_LOBBY_ID,
        type: 'transcript',
        content: 'Message 1',
        timestamp: new Date().toISOString(),
      };
      const data2: AmbientMetadata = {
        userId: TEST_USER_ID,
        lobbyId: TEST_LOBBY_ID,
        type: 'transcript',
        content: 'Message 2',
        timestamp: new Date().toISOString(),
      };

      await redisService.appendToStream(TEST_LOBBY_ID, data1);
      await redisService.appendToStream(TEST_LOBBY_ID, data2);

      const buffer = await redisService.getBufferFragment(TEST_LOBBY_ID, 10);
      expect(buffer.length).toBe(2);
      // xrevrange returns in reverse order
      expect(buffer[0]!.content).toBe('Message 2');
      expect(buffer[1]!.content).toBe('Message 1');
    });
  });
});
