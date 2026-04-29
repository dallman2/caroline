import RedisMock from 'ioredis-mock';

/**
 * Creates a mocked Redis instance for unit testing.
 */
export function createRedisMock() {
  return new RedisMock();
}

/**
 * Common test constants
 */
export const TEST_LOBBY_ID = 'test-lobby-id';
export const TEST_USER_ID = 'test-user-id';
