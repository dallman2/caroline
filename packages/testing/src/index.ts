import RedisMock from 'ioredis-mock';
import type { Redis } from 'ioredis';

/**
 * Creates a mocked Redis instance for unit testing.
 */
export function createRedisMock(): Redis {
  return new RedisMock() as unknown as Redis;
}

/**
 * Common test constants
 */
export const TEST_LOBBY_ID = 'test-lobby-id';
export const TEST_USER_ID = 'test-user-id';
