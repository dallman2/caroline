import Redis from 'ioredis';
import { logger } from '@caroline/shared';

export interface AmbientMetadata {
  userId: string;
  lobbyId: string;
  type: 'transcript' | 'physical' | 'emotion' | 'telemetry';
  content: string;
  timestamp: string;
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
    const record = [
      'userId', data.userId,
      'type', data.type,
      'content', data.content,
      'timestamp', data.timestamp
    ];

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
        timestamp: data.timestamp || ''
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
        timestamp: data.timestamp || ''
      } as AmbientMetadata;
    });
  }

  async close() {
    await this.client.quit();
  }
}
