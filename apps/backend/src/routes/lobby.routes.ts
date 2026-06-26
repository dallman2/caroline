import { Router } from 'express';
import { RedisService } from '../services/redis.service';
import { AuthService } from '../services/auth.service';
import { AutomergeService } from '../services/automerge.service';
import { SyncService } from '../services/sync.service';
import { LobbyRepository } from '../db/lobby.repository';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { createLobbyMembershipMiddleware } from '../middleware/lobby-membership';
import { logger } from '@caroline/shared';

export function createLobbyRouter(
  redisService: RedisService, 
  automergeService: AutomergeService,
  authService: AuthService,
  syncService: SyncService,
  lobbyRepository = new LobbyRepository()
) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(authService);
  const requireMembership = createLobbyMembershipMiddleware(lobbyRepository);

  /**
   * List: Get all lobbies for the current user.
   */
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const userId = req.user!.id;
      const lobbies = await lobbyRepository.findByMember(userId);
      res.json(lobbies);
    } catch (error) {
      logger.error('Failed to list lobbies', { error: error as Error, userId: req.user?.id });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Create: Initialize a new lobby.
   */
  router.post('/', authMiddleware, async (req, res) => {
    const { name } = req.body;
    try {
      const userId = req.user!.id;
      const lobby = await lobbyRepository.create({
        name: name || 'New Whiteboard',
        creatorId: userId
      });
      await redisService.registerActiveLobby(lobby.id);
      await redisService.createConsumerGroup(lobby.id);
      logger.info('Created lobby', { lobbyId: lobby.id, userId, name });
      res.status(201).json(lobby);
    } catch (error) {
      logger.error('Failed to create lobby', { error: error as Error, userId: req.user?.id });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Ingress: Append metadata to the ambient buffer (Redis Stream).
   */
  router.post('/:id/stream', authMiddleware, requireMembership, async (req, res) => {
    const { id } = req.params;
    const metadata = req.body;

    if (!id) return res.status(400).json({ error: 'Missing lobby ID' });

    try {
      const userId = req.user!.id;
      await redisService.appendToStream(id, {
        ...metadata,
        userId: userId,
        lobbyId: id,
        timestamp: metadata.timestamp || new Date().toISOString()
      });

      res.status(202).json({ status: 'accepted', lobby_id: id });
    } catch (error) {
      logger.error('Failed to append to ambient buffer', { 
        error: error as Error,
        lobby_id: id 
      });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Egress: Retrieve a sliding window of the transcript for the Distiller.
   */
  router.get('/:id/buffer', authMiddleware, requireMembership, async (req, res) => {
    const { id } = req.params;
    const windowMs = parseInt(req.query['windowMs'] as string) || 5 * 60 * 1000;

    if (!id) return res.status(400).json({ error: 'Missing lobby ID' });

    try {
      const buffer = await redisService.getBufferWindow(id, windowMs);
      const filterType = req.query['type'] as string | undefined;
      const result = filterType ? buffer.filter(item => item.type === filterType) : buffer;
      res.json({
        lobby_id: id,
        windowMs,
        count: result.length,
        data: result
      });
    } catch (error) {
      logger.error('Failed to retrieve ambient buffer', { 
        error: error as Error,
        lobby_id: id 
      });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Egress: Fetch high-speed binary snapshot to bootstrap the state.
   */
  router.get('/:id/snapshot', authMiddleware, requireMembership, async (req, res) => {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Missing lobby ID' });

    try {
      const doc = await automergeService.loadSnapshot(id);
      if (!doc) {
        return res.status(404).json({ error: 'Lobby not found or has no state' });
      }

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Automerge = require('@automerge/automerge');
      const binary = Automerge.save(doc);
      
      res.setHeader('Content-Type', 'application/octet-stream');
      res.send(Buffer.from(binary));
    } catch (error) {
      logger.error('Failed to retrieve Automerge snapshot', { 
        error: error as Error,
        lobby_id: id 
      });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Invite Logic: Generate a single-use, 24-hour invite token.
   */
  router.post('/:id/invite', authMiddleware, requireMembership, async (req, res) => {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Missing lobby ID' });
    try {
      const token = await authService.generateInviteToken(id);
      res.json({ token, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() });
    } catch (error) {
      logger.error('Failed to generate invite', { error: error as Error, lobbyId: id });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Join Logic: Accept an invite token and join the lobby.
   */
  router.post('/join', authMiddleware, async (req, res) => {
    const { token } = req.body;
    try {
      const userId = req.user!.id;
      const lobbyId = await authService.acceptInvite(userId, token);
      res.json({ status: 'joined', lobbyId });
    } catch (error) {
      logger.error('Failed to join lobby', { error: error as Error });
      res.status(403).json({ error: error instanceof Error ? error.message : 'Forbidden' });
    }
  });

  /**
   * Join without token: Add the authenticated user as a member of the lobby.
   */
  router.post('/:id/join', authMiddleware, async (req, res) => {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Missing lobby ID' });
    try {
      const userId = req.user!.id;
      await lobbyRepository.addMember(id, userId);
      res.json({ status: 'joined', lobbyId: id });
    } catch (error) {
      logger.error('Failed to join lobby', { error: error as Error, lobbyId: id, userId: req.user?.id });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Delete: Remove an entire lobby (creator only).
   */
  router.delete('/:id', authMiddleware, requireMembership, async (req, res) => {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Missing lobby ID' });

    try {
      const userId = req.user!.id;
      const lobby = await lobbyRepository.findById(id);
      if (!lobby) return res.status(404).json({ error: 'Lobby not found' });
      if (lobby.creatorId !== userId) {
        return res.status(403).json({ error: 'Only the creator can delete a lobby' });
      }

      await lobbyRepository.delete(id);
      await redisService.deleteLobbyKeys(id);
      logger.info('Deleted lobby', { lobbyId: id, userId });
      res.status(204).end();
    } catch (error) {
      logger.error('Failed to delete lobby', { error: error as Error, lobbyId: id });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Revocation: Remove a member and drop their active connections.
   */
  router.delete('/:id/member/:userId', authMiddleware, requireMembership, async (req, res) => {
    const { id, userId } = req.params;
    if (!id || !userId) return res.status(400).json({ error: 'Missing parameters' });
    try {
      await authService.revokeMembership(id, userId);
      syncService.kickUser(id, userId);
      res.status(204).end();
    } catch (error) {
      logger.error('Failed to revoke membership', { error: error as Error, lobbyId: id, userId });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
