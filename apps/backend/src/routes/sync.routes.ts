import { Router } from 'express';
import { SyncService } from '../services/sync.service';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { AuthService } from '../services/auth.service';
import { logger } from '@caroline/shared';

export function createSyncRouter(syncService: SyncService, authService: AuthService) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(authService);

  /**
   * Egress: Server-Sent Events (Server -> Client)
   */
  router.get('/lobby/:id/connect', authMiddleware, async (req, res) => {
    const lobbyId = req.params.id;
    const user = req.user;

    if (!lobbyId || !user) {
      res.status(400).json({ error: 'Missing lobby ID or unauthorized' });
      return;
    }

    const userId = user.id;

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
      const client = await syncService.registerClient(res, userId, lobbyId);

      // Keep connection alive with heartbeat
      const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 30000);

      req.on('close', () => {
        clearInterval(heartbeat);
        syncService.removeClient(client);
      });
    } catch (error) {
      logger.error('Failed to register SSE client', { 
        error: error as Error,
        lobbyId,
        userId
      });
      // SSE error handling is tricky once headers are sent, 
      // but here we can still end the response.
      res.end();
    }
  });

  /**
   * Ingress: HTTP POST (Client -> Server)
   */
  router.post('/lobby/:id/sync', authMiddleware, (req, res) => {
    const lobbyId = req.params.id;
    const user = req.user;
    
    if (!lobbyId || !user) {
      res.status(400).json({ error: 'Missing lobby ID or unauthorized' });
      return;
    }

    const userId = user.id;
    
    try {
      // Body will be binary from client, base64 encoded for JSON or raw
      const binaryData = Buffer.from(req.body.message, 'base64');
      syncService.receiveUpdate(lobbyId, userId, binaryData);
      
      res.status(204).end();
    } catch (error) {
      logger.error('Failed to process client sync message', { 
        error: error as Error,
        lobbyId 
      });
      res.status(400).json({ error: 'Invalid sync message' });
    }
  });

  return router;
}
