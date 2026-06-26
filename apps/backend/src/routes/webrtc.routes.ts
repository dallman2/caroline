import { Router } from 'express';
import { WebRtcService } from '../services/webrtc.service';
import { AuthService } from '../services/auth.service';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { createLobbyMembershipMiddleware } from '../middleware/lobby-membership';
import { LobbyRepository } from '../db/lobby.repository';
import { logger } from '@caroline/shared';

export function createWebRtcRouter(
  webrtcService: WebRtcService,
  authService: AuthService,
  lobbyRepository = new LobbyRepository()
) {
  const router = Router();
  const authMiddleware = createAuthMiddleware(authService);
  const requireMembership = createLobbyMembershipMiddleware(lobbyRepository);

  const transportParams = (transport: { id: string; iceParameters: unknown; iceCandidates: unknown; dtlsParameters: unknown }) => ({
    id: transport.id,
    iceParameters: transport.iceParameters,
    iceCandidates: transport.iceCandidates,
    dtlsParameters: transport.dtlsParameters,
  });

  // Get Router RTP Capabilities
  router.get('/:lobbyId/capabilities', authMiddleware, requireMembership, async (req, res) => {
    try {
      const { lobbyId } = req.params;
      if (!lobbyId) return res.status(400).json({ error: 'Missing lobby ID' });
      const capabilities = await webrtcService.getRouterRtpCapabilities(lobbyId);
      res.json({ routerRtpCapabilities: capabilities });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  });

  // Create Send Transport
  router.post('/:lobbyId/transport', authMiddleware, requireMembership, async (req, res) => {
    try {
      const { lobbyId } = req.params;
      if (!lobbyId) return res.status(400).json({ error: 'Missing lobby ID' });
      const userId = req.user?.id;
      const transport = await webrtcService.createTransport(lobbyId, userId);
      
      res.json(transportParams(transport));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create transport', { error: { message }, extra: { lobbyId: req.params.lobbyId } });
      res.status(500).json({ error: message });
    }
  });

  // Create Receive Transport (for consuming remote producers)
  router.post('/:lobbyId/recv-transport', authMiddleware, requireMembership, async (req, res) => {
    try {
      const { lobbyId } = req.params;
      if (!lobbyId) return res.status(400).json({ error: 'Missing lobby ID' });
      const userId = req.user?.id;
      const transport = await webrtcService.createTransport(lobbyId, userId);
      
      res.json(transportParams(transport));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create recv transport', { error: { message }, extra: { lobbyId: req.params.lobbyId } });
      res.status(500).json({ error: message });
    }
  });

  // Connect Transport
  router.post('/transport/:transportId/connect', authMiddleware, async (req, res) => {
    try {
      const { transportId } = req.params;
      if (!transportId) return res.status(400).json({ error: 'Missing transport ID' });
      const { dtlsParameters } = req.body;
      await webrtcService.connectTransport(transportId, dtlsParameters);
      res.json({ success: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  });

  // Produce
  router.post('/transport/:transportId/produce', authMiddleware, async (req, res) => {
    try {
      const { transportId } = req.params;
      if (!transportId) return res.status(400).json({ error: 'Missing transport ID' });
      const { kind, rtpParameters, appData, lobbyId } = req.body;
      
      const producer = await webrtcService.produce(lobbyId, transportId, kind, rtpParameters, { ...appData, lobbyId });
      
      res.json({ id: producer.id });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to produce', { error: { message }, extra: { transportId: req.params.transportId } });
      res.status(500).json({ error: message });
    }
  });

  // List producers in a lobby
  router.get('/:lobbyId/producers', authMiddleware, requireMembership, async (req, res) => {
    try {
      const { lobbyId } = req.params;
      if (!lobbyId) return res.status(400).json({ error: 'Missing lobby ID' });
      const producers = webrtcService.getProducersForLobby(lobbyId);
      const result = producers.map(p => ({
        producerId: p.id,
        kind: p.kind,
        userId: p.userId,
      }));
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  });

  // Consume a remote producer
  router.post('/transport/:transportId/consume', authMiddleware, async (req, res) => {
    try {
      const { transportId } = req.params;
      if (!transportId) return res.status(400).json({ error: 'Missing transport ID' });
      const { producerId, rtpCapabilities } = req.body;

      const consumer = await webrtcService.consume(transportId, producerId, rtpCapabilities);

      res.json({
        id: consumer.id,
        producerId: consumer.producerId,
        kind: consumer.kind,
        rtpParameters: consumer.rtpParameters,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to consume', { error: { message }, extra: { transportId: req.params.transportId, producerId: req.body.producerId } });
      res.status(500).json({ error: message });
    }
  });

  return router;
}
