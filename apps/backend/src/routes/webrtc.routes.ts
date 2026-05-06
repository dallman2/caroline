import { Router } from 'express';
import { WebRtcService } from '../services/webrtc.service';
import { AuthService } from '../services/auth.service';
import { logger } from '@caroline/shared';

export function createWebRtcRouter(webrtcService: WebRtcService, authService: AuthService) {
  const router = Router();

  // Get Router RTP Capabilities
  router.get('/:lobbyId/capabilities', async (req, res) => {
    try {
      const { lobbyId } = req.params;
      const capabilities = await webrtcService.getRouterRtpCapabilities(lobbyId);
      res.json({ routerRtpCapabilities: capabilities });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Create Transport
  router.post('/:lobbyId/transport', async (req, res) => {
    try {
      const { lobbyId } = req.params;
      const transport = await webrtcService.createTransport(lobbyId);
      
      res.json({
        id: transport.id,
        iceParameters: transport.iceParameters,
        iceCandidates: transport.iceCandidates,
        dtlsParameters: transport.dtlsParameters,
      });
    } catch (error: any) {
      logger.error('Failed to create transport', { error: { message: error.message }, extra: { lobbyId: req.params.lobbyId } });
      res.status(500).json({ error: error.message });
    }
  });

  // Connect Transport
  router.post('/transport/:transportId/connect', async (req, res) => {
    try {
      const { transportId } = req.params;
      const { dtlsParameters } = req.body;
      await webrtcService.connectTransport(transportId, dtlsParameters);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Produce
  router.post('/transport/:transportId/produce', async (req, res) => {
    try {
      const { transportId } = req.params;
      const { kind, rtpParameters, appData, lobbyId } = req.body;
      
      const producer = await webrtcService.produce(lobbyId, transportId, kind, rtpParameters, { ...appData, lobbyId });
      
      res.json({ id: producer.id });
    } catch (error: any) {
      logger.error('Failed to produce', { error: { message: error.message }, extra: { transportId: req.params.transportId } });
      res.status(500).json({ error: error.message });
    }
  });

  return router;
}
