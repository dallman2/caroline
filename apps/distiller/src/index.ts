import './env';
import { logger } from '@caroline/shared';
import { initTracer } from '@caroline/shared/node';
import Redis from 'ioredis';

// Initialize tracing
initTracer('caroline-distiller');

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

logger.info('Caroline Distiller starting up...');

/**
 * Fetches the sliding window of metadata from Redis for a specific lobby.
 */
async function fetchLobbyBuffer(lobbyId: string, windowMs = 5 * 60 * 1000) {
  const streamKey = `lobby:${lobbyId}:stream`;
  const startTime = Date.now() - windowMs;
  
  // Use XREVRANGE to get the most recent entries
  const results = await redis.xrevrange(streamKey, '+', startTime.toString());
  
  return results.map(([id, fields]) => {
    const data: Record<string, string> = {};
    for (let i = 0; i < fields.length; i += 2) {
      data[fields[i]] = fields[i + 1];
    }
    return { id, ...data };
  });
}

/**
 * Main worker loop
 */
async function workerLoop() {
  while (true) {
    try {
      // In a real scenario, we'd fetch a list of active lobbies from a 'active_lobbies' set
      // or query the database. For now, we'll use a placeholder or check for all keys.
      // For Sprint 1, we'll assume there might be lobbies to process.
      
      const keys = await redis.keys('lobby:*:stream');
      const lobbyIds = keys.map(k => k.split(':')[1]);

      if (lobbyIds.length === 0) {
        logger.debug('No active lobbies found.');
      }

      for (const lobbyId of lobbyIds) {
        const buffer = await fetchLobbyBuffer(lobbyId);
        
        if (buffer.length > 0) {
          logger.info(`Processing ${buffer.length} events for lobby ${lobbyId}`, {
            lobbyId,
            eventCount: buffer.length
          });

          // TODO: Pass to LLM for extraction (Sprint 3)
          // For now, we just "distill" by logging the content count
          const transcripts = buffer.filter(e => e.type === 'transcript');
          if (transcripts.length > 0) {
            logger.debug(`Found ${transcripts.length} transcript fragments for distillation`, { lobbyId });
          }
        }
      }

      // Poll every 10 seconds
      await new Promise(resolve => setTimeout(resolve, 10000));
    } catch (error) {
      logger.error('Error in distiller worker loop', { error: error as Error });
      await new Promise(resolve => setTimeout(resolve, 15000));
    }
  }
}

// Handle shutdown
process.on('SIGTERM', async () => {
  logger.info('Shutting down distiller...');
  await redis.quit();
  process.exit(0);
});

workerLoop();
