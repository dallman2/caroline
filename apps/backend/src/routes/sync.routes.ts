import { Router } from 'express';
import { SyncService } from '../services/sync.service';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { createLobbyMembershipMiddleware } from '../middleware/lobby-membership';
import { AuthService } from '../services/auth.service';
import type { RedisService } from '../services/redis.service';
import type { PresenceService } from '../services/presence.service';
import { LobbyRepository } from '../db/lobby.repository';
import { logger } from '@caroline/shared';

export function createSyncRouter(
  syncService: SyncService,
  authService: AuthService,
  redisService?: RedisService,
  lobbyRepository = new LobbyRepository(),
  presenceService?: PresenceService,
) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(authService);
  const requireMembership = createLobbyMembershipMiddleware(lobbyRepository);

  /**
   * Egress: Server-Sent Events (Server -> Client)
   * Single merged stream carrying Automerge CRDT sync + transcripts + peer events + mute signals.
   */
  router.get('/lobby/:id/connect', authMiddleware, requireMembership, async (req, res) => {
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
    res.flushHeaders();

    try {
      const client = await syncService.registerClient(res, userId, lobbyId);

      // Presence-snapshot: send the current participant list to the registering
      // client before transcript history so late-joiners have a complete view.
      // This prevents the cross-tab divergence where a tab that connects after
      // another peer's transports exist never receives that peer's peer-joined.
      // Also includes existing producers so late-joiners can consume pre-existing
      // audio/video without relying solely on the consumeExistingProducers REST fallback.
      if (presenceService) {
        const participants = presenceService.snapshotForLobby(lobbyId);
        const producers = presenceService.getExistingProducers(lobbyId);
        if (participants.length > 0 || producers.length > 0) {
          const payload = `event: presence-snapshot\ndata: ${JSON.stringify({ participants, producers })}\n\n`;
          res.write(payload);
        }
      }

      // Replay transcript history after initial sync — registerClient already
      // sent the first Automerge sync frames, giving the client time to set up
      // named-event listeners before history arrives
      if (redisService) {
        try {
          const oneHourMs = 60 * 60 * 1000;
          const history = await redisService.getBufferWindow(lobbyId, oneHourMs);
          const transcripts = history.filter((item: { type: string }) => item.type === 'transcript');
          syncService.replayHistory(res, transcripts);
        } catch (error) {
          logger.error('Failed to replay transcript history on sync connect', {
            error: error as Error,
            lobbyId,
          });
        }
      }

      // Keep connection alive with heartbeat
      const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 30000);

      res.on('close', () => {
        clearInterval(heartbeat);
        syncService.removeClient(client);
      });
    } catch (error) {
      logger.error('Failed to register SSE client', {
        error: error as Error,
        lobbyId,
        userId
      });
      res.end();
    }
  });

  /**
   * Ingress: HTTP POST (Client -> Server)
   */
  router.post('/lobby/:id/sync', authMiddleware, requireMembership, async (req, res) => {
    const lobbyId = req.params.id;
    const user = req.user;

    if (!lobbyId || !user) {
      res.status(400).json({ error: 'Missing lobby ID or unauthorized' });
      return;
    }

    const userId = user.id;

    try {
      const message = req.body.message;
      if (!message || !/^[A-Za-z0-9+/]*={0,2}$/.test(message)) {
        res.status(400).json({ error: 'Invalid base64 message' });
        return;
      }
      const binaryData = Buffer.from(message, 'base64');
      await syncService.receiveUpdate(lobbyId, userId, binaryData);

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
