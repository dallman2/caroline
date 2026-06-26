import Redis from 'ioredis';
import { logger } from '@caroline/shared';

export interface AmbientMetadata {
  userId: string;
  lobbyId: string;
  type: 'transcript' | 'physical' | 'emotion' | 'telemetry';
  content: string;
  timestamp: string;
  speaker?: string;
}

export class RedisService {
  private client: Redis;

  constructor(client?: Redis) {
    this.client = client || new Redis(process.env['REDIS_URL'] || 'redis://localhost:6379');
    
    this.client.on('error', (err) => {
      logger.error('Redis connection error', { error: err });
    });
  }

  /**
   * Appends metadata to the lobby's stream.
   * Uses MAXLEN to ensure the stream doesn't grow indefinitely (sliding window).
   */
  async appendToStream(lobbyId: string, data: AmbientMetadata): Promise<string> {
    const streamKey = `lobby:${lobbyId}:stream`;
    
    // Convert metadata to a flat string record for Redis Streams
    const record: string[] = [
      'userId', data.userId,
      'type', data.type,
      'content', data.content,
      'timestamp', data.timestamp
    ];
    if (data.speaker) {
      record.push('speaker', data.speaker);
    }

    // Maintain a window of ~10,000 events per lobby for the distiller
    const id = await this.client.xadd(streamKey, 'MAXLEN', '~', 10000, '*', ...record);
    if (!id) throw new Error('Failed to append to stream');
    logger.debug('Appended to ambient stream', { lobbyId, userId: data.userId, streamId: id });
    return id;
  }

  /**
   * Retrieves a window of metadata from the stream based on time.
   * @param lobbyId The lobby to read from.
   * @param windowMs The time window in milliseconds (defaults to 5 minutes).
   */
  async getBufferWindow(lobbyId: string, windowMs = 5 * 60 * 1000): Promise<AmbientMetadata[]> {
    const streamKey = `lobby:${lobbyId}:stream`;
    const now = Date.now();
    const startTime = now - windowMs;
    
    // Redis Stream IDs are <timestamp>-<sequence>. 
    // We can use the timestamp as the start of the range.
    const results = await this.client.xrevrange(streamKey, '+', startTime.toString());
    logger.debug('Retrieved ambient window', { lobbyId, count: results.length, windowMs });

    return results.map(([id, fields]) => {
      const data: Record<string, string> = {};
      if (fields) {
        for (let i = 0; i < fields.length; i += 2) {
          const key = fields[i];
          const val = fields[i + 1];
          if (key !== undefined && val !== undefined) {
            data[key] = val;
          }
        }
      }

      return {
        id,
        userId: data.userId || '',
        lobbyId,
        type: (data.type || 'unknown') as AmbientMetadata['type'],
        content: data.content || '',
        timestamp: data.timestamp || '',
        speaker: data.speaker || data.userId || '',
      } as AmbientMetadata;
    });
  }

  /**
   * Retrieves a window of metadata from the stream.
   * @param count Number of items to retrieve.
   */
  async getBufferFragment(lobbyId: string, count = 100): Promise<AmbientMetadata[]> {
    const streamKey = `lobby:${lobbyId}:stream`;
    
    // Read the last 'count' items
    const results = await this.client.xrevrange(streamKey, '+', '-', 'COUNT', count);
    logger.debug('Retrieved ambient fragment', { lobbyId, count: results.length });

    return results.map(([id, fields]) => {
      // Redis returns fields as [key1, val1, key2, val2...]
      const data: Record<string, string> = {};
      if (fields) {
        for (let i = 0; i < fields.length; i += 2) {
          const key = fields[i];
          const val = fields[i + 1];
          if (key !== undefined && val !== undefined) {
            data[key] = val;
          }
        }
      }

      return {
        id, // The Redis Stream ID (timestamp-seq)
        userId: data.userId || '',
        lobbyId,
        type: (data.type || 'unknown') as AmbientMetadata['type'],
        content: data.content || '',
        timestamp: data.timestamp || '',
        speaker: data.speaker || data.userId || '',
      } as AmbientMetadata;
    });
  }

  /**
   * Creates the consumer group for a lobby's stream.
   * Uses MKSTREAM to create the stream if it doesn't exist yet.
   * Idempotent — ignores BUSYGROUP if the group already exists.
   */
  async createConsumerGroup(lobbyId: string): Promise<void> {
    const streamKey = `lobby:${lobbyId}:stream`;
    const groupName = 'distiller';
    try {
      await this.client.xgroup('CREATE', streamKey, groupName, '$', 'MKSTREAM');
      logger.info('Created Redis consumer group', { lobbyId, streamKey, group: groupName });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('BUSYGROUP')) {
        logger.debug('Consumer group already exists', { lobbyId, group: groupName });
      } else {
        throw err;
      }
    }
  }

  /**
   * Destroys the consumer group for a lobby's stream.
   */
  async destroyConsumerGroup(lobbyId: string): Promise<void> {
    const streamKey = `lobby:${lobbyId}:stream`;
    const groupName = 'distiller';
    try {
      await this.client.xgroup('DESTROY', streamKey, groupName);
      logger.info('Destroyed Redis consumer group', { lobbyId, streamKey, group: groupName });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('NOGROUP')) {
        logger.debug('Consumer group does not exist', { lobbyId, group: groupName });
      } else {
        throw err;
      }
    }
  }

  /**
   * Deletes all Redis keys associated with a lobby (stream, distiller state, consumer group).
   */
  async deleteLobbyKeys(lobbyId: string): Promise<void> {
    await this.destroyConsumerGroup(lobbyId);
    const keys = await this.client.keys(`lobby:${lobbyId}:*`);
    if (keys.length > 0) {
      await this.client.del(...keys);
      logger.info('Cleaned up lobby Redis keys', { lobbyId, keyCount: keys.length });
    }
    await this.client.srem('distiller:active-lobbies', lobbyId);
  }

  /**
   * Registers a lobby in the active lobbies set for the distiller's O(1) discovery.
   */
  async registerActiveLobby(lobbyId: string): Promise<void> {
    await this.client.sadd('distiller:active-lobbies', lobbyId);
  }

  /**
   * Returns all active lobby IDs for the distiller to poll.
   */
  async getActiveLobbies(): Promise<string[]> {
    return this.client.smembers('distiller:active-lobbies');
  }

  /**
   * Reads new entries from a lobby's consumer group via XREADGROUP.
   */
  async readGroupStream(
    lobbyId: string,
    consumerGroup: string,
    consumerId: string,
    count: number,
    blockMs: number
  ): Promise<Array<{ id: string; fields: Record<string, string> }>> {
    const streamKey = `lobby:${lobbyId}:stream`;
    try {
      const results = await this.client.xreadgroup(
        'GROUP', consumerGroup, consumerId,
        'COUNT', count,
        'BLOCK', blockMs,
        'STREAMS', streamKey, '>'
      );
      if (!results || results.length === 0) return [];

      const [, entries] = results[0] as [string, Array<[string, string[]]>];
      return entries.map(([id, fields]) => {
        const data: Record<string, string> = {};
        for (let i = 0; i < fields.length; i += 2) {
          const key = fields[i];
          const val = fields[i + 1];
          if (key && val) data[key] = val;
        }
        return { id, fields: data };
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('NOGROUP')) {
        logger.warn('Consumer group does not exist for stale lobby — cleaning up', { lobbyId });
        await this.cleanupStaleLobby(lobbyId);
        return [];
      }
      throw err;
    }
  }

  /**
   * ACKs processed entries in the consumer group.
   */
  async ackGroupStream(lobbyId: string, consumerGroup: string, ...entryIds: string[]): Promise<void> {
    const streamKey = `lobby:${lobbyId}:stream`;
    await this.client.xack(streamKey, consumerGroup, ...entryIds);
  }

  /**
   * Reclaims stale (unacked) entries via XAUTOCLAIM.
   */
  async autoclaimStale(
    lobbyId: string,
    consumerGroup: string,
    consumerId: string,
    minIdleMs: number,
    count: number
  ): Promise<Array<{ id: string; fields: Record<string, string> }>> {
    const streamKey = `lobby:${lobbyId}:stream`;
    const results = await this.client.xautoclaim(
      streamKey, consumerGroup, consumerId,
      minIdleMs, '0-0',
      'COUNT', count
    ) as [string, Array<[string, string[]]>, string[]];

    const entries = results[1];
    if (!entries || entries.length === 0) return [];

    return entries.map(([id, fields]) => {
      const data: Record<string, string> = {};
      for (let i = 0; i < fields.length; i += 2) {
        const key = fields[i];
        const val = fields[i + 1];
        if (key && val) data[key] = val;
      }
      return { id, fields: data };
    });
  }

  /**
   * Returns the XPENDING count for a consumer group.
   */
  async getPendingCount(lobbyId: string, consumerGroup: string): Promise<number> {
    const streamKey = `lobby:${lobbyId}:stream`;
    const pending = await this.client.xpending(streamKey, consumerGroup);
    return typeof pending?.[0] === 'number' ? pending[0] : 0;
  }

  /**
   * Returns extended XPENDING info for entries, including delivery count.
   */
  async getPendingExtended(
    lobbyId: string,
    consumerGroup: string,
    start: string,
    end: string,
    count: number
  ): Promise<Array<{ id: string; consumer: string; idleMs: number; deliveryCount: number }>> {
    const streamKey = `lobby:${lobbyId}:stream`;
    const results = await this.client.xpending(
      streamKey, consumerGroup, 'IDLE', 0, start, end, count
    );
    if (!Array.isArray(results)) return [];
    return (results as Array<[string, string, number, number]>).map(
      ([id, consumer, idleMs, deliveryCount]) => ({ id, consumer, idleMs, deliveryCount })
    );
  }

  /**
   * Gets the latest stream entry timestamp for recency sorting.
   */
  async getLatestStreamTimestamp(lobbyId: string): Promise<number> {
    const streamKey = `lobby:${lobbyId}:stream`;
    const latest = await this.client.xrevrange(streamKey, '+', '-', 'COUNT', 1);
    if (latest.length > 0 && latest[0]?.[0]) {
      return parseInt(latest[0][0]!.split('-')[0]!, 10);
    }
    return 0;
  }

  /**
   * Dead-letters an entry: XADD to DLQ stream, then XACK from main stream.
   */
  async deadLetterEntry(lobbyId: string, consumerGroup: string, entryId: string, fields: Record<string, string>): Promise<void> {
    const streamKey = `lobby:${lobbyId}:stream`;
    const dlqKey = `lobby:${lobbyId}:dlq`;
    await this.client.xadd(dlqKey, 'MAXLEN', '~', 10000, '*',
      'originalId', entryId,
      'userId', fields.userId || '',
      'type', fields.type || '',
      'content', fields.content || '',
      'timestamp', fields.timestamp || ''
    );
    await this.client.xack(streamKey, consumerGroup, entryId);
  }

  /**
   * Destroys the consumer group for a lobby and removes the pending gauge label.
   */
  async cleanupStaleLobby(lobbyId: string): Promise<void> {
    await this.destroyConsumerGroup(lobbyId);
    const staleKeys = await this.client.keys(`lobby:${lobbyId}:*`);
    if (staleKeys.length > 0) {
      await this.client.del(...staleKeys);
      logger.info('Cleaned up stale lobby keys', { lobbyId, keyCount: staleKeys.length });
    }
    await this.client.srem('distiller:active-lobbies', lobbyId);
  }

  async close() {
    await this.client.quit();
  }
}
