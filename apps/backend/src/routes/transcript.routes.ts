import { Router } from 'express';
import { SseService } from '../services/sse.service';
import { AuthService } from '../services/auth.service';
import { RedisService } from '../services/redis.service';
import { logger } from '@caroline/shared';

export function createTranscriptRouter(
  sseService: SseService, 
  authService: AuthService,
  redisService: RedisService
) {
  const router = Router();

  router.get('/:lobbyId/stream', async (req, res) => {
    const { lobbyId } = req.params;
    const token = req.query.token as string;

    if (!token) {
        logger.warn('SSE connection attempt without token', { extra: { lobbyId } });
        return res.status(401).end();
    }

    let userId: string | undefined;
    try {
      const payload = authService.verifyToken(token);
      userId = payload.sub;
    } catch {
        logger.warn('SSE connection attempt with invalid token', { extra: { lobbyId } });
        return res.status(401).end();
    }

    // Set headers for SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Replay last hour of history
    try {
      const oneHourMs = 60 * 60 * 1000;
      const history = await redisService.getBufferWindow(lobbyId, oneHourMs);
      const transcripts = history.filter(item => item.type === 'transcript');
      sseService.replayHistory(res, transcripts);
    } catch (error) {
      logger.error('Failed to replay transcript history', { error: error as Error, lobbyId });
    }

    sseService.addClient(lobbyId, res, userId);

    // Keep connection alive
    const keepAlive = setInterval(() => {
      res.write(': keep-alive\n\n');
    }, 30000);

    res.on('close', () => {
      clearInterval(keepAlive);
    });
  });

  return router;
}
