import { Router } from 'express';
import { RedisService, AmbientMetadata } from '../services/redis.service';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { createLobbyMembershipMiddleware } from '../middleware/lobby-membership';
import { AuthService } from '../services/auth.service';
import { LobbyRepository } from '../db/lobby.repository';
import { logger } from '@caroline/shared';

export function createIngressRouter(
  redisService: RedisService,
  authService: AuthService,
  lobbyRepository = new LobbyRepository()
) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(authService);
  const requireMembership = createLobbyMembershipMiddleware(lobbyRepository);

  /**
   * Ingress: Metadata Telemetry (Client -> Server)
   * Receives ambient metadata (transcripts, telemetry, etc) and pipes to Redis Streams.
   */
  router.post('/lobby/:id/telemetry', authMiddleware, requireMembership, async (req, res) => {
    const lobbyId = req.params.id;
    const user = req.user;
    
    if (!lobbyId) return res.status(400).json({ error: 'Missing lobby ID' });
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const userId = user.id;
    const { type, content } = req.body;

    if (!type || !content) {
      return res.status(400).json({ error: 'Missing type or content' });
    }

    const ALLOWED_TYPES = ['transcript', 'physical', 'emotion', 'telemetry'] as const;
    if (!ALLOWED_TYPES.includes(type)) {
      return res.status(400).json({ error: `Invalid type: ${type}` });
    }

    try {
      const metadata: AmbientMetadata = {
        userId,
        lobbyId,
        type,
        content: typeof content === 'string' ? content : JSON.stringify(content),
        timestamp: new Date().toISOString()
      };

      await redisService.appendToStream(lobbyId, metadata);
      
      res.status(202).json({ status: 'accepted' });
    } catch (error) {
      logger.error('Failed to process telemetry ingress', { 
        error: error as Error,
        lobbyId,
        userId
      });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
