import { Router } from 'express';
import { SseService } from '../services/sse.service';
import { AuthService } from '../services/auth.service';

export function createTranscriptRouter(sseService: SseService, authService: AuthService) {
  const router = Router();

  router.get('/:lobbyId/stream', (req, res) => {
    const { lobbyId } = req.params;
    const token = req.query.token as string;

    if (!token) {
        logger.warn('SSE connection attempt without token', { extra: { lobbyId } });
        return res.status(401).end();
    }

    try {
        authService.verifyToken(token);
    } catch (e) {
        logger.warn('SSE connection attempt with invalid token', { extra: { lobbyId } });
        return res.status(401).end();
    }

    // Set headers for SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    sseService.addClient(lobbyId, res);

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
