import Redis from 'ioredis';
import { logger } from '@caroline/shared';

export interface AmbientMetadata {
  userId: string;
  lobbyId: string;
  type: 'transcript' | 'physical' | 'emotion';
  content: string;
  timestamp: string;
}

export class RedisService {
  private client: Redis;

  constructor() {
    this.client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
    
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
    const record = [
      'userId', data.userId,
      'type', data.type,
      'content', data.content,
      'timestamp', data.timestamp
    ];

    // Maintain a window of ~10,000 events per lobby for the distiller
    return await this.client.xadd(streamKey, 'MAXLEN', '~', 10000, '*', ...record);
  }

  /**
   * Retrieves a window of metadata from the stream.
   * @param count Number of items to retrieve.
   */
  async getBufferFragment(lobbyId: string, count = 100): Promise<AmbientMetadata[]> {
    const streamKey = `lobby:${lobbyId}:stream`;
    
    // Read the last 'count' items
    const results = await this.client.xrevrange(streamKey, '+', '-', 'COUNT', count);

    return results.map(([id, fields]) => {
      // Redis returns fields as [key1, val1, key2, val2...]
      const data: any = {};
      for (let i = 0; i < fields.length; i += 2) {
        data[fields[i]] = fields[i + 1];
      }

      return {
        id, // The Redis Stream ID (timestamp-seq)
        userId: data.userId,
        lobbyId,
        type: data.type,
        content: data.content,
        timestamp: data.timestamp
      } as AmbientMetadata;
    });
  }

  async close() {
    await this.client.quit();
  }
}
