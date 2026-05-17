import { Router, Request, Response } from 'express';
import { MuteService } from '../services/mute.service';
import { AuthService } from '../services/auth.service';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { logger } from '@caroline/shared';

export function createMuteRouter(
  muteService: MuteService,
  authService: AuthService
) {
  const router = Router();
  const auth = createAuthMiddleware(authService);

  router.post('/api/v1/lobby/:id/mute', auth, (req: Request, res: Response) => {
    const { id } = req.params as { id: string };
    const uid = req.user!.id;

    try {
      const result = muteService.initiateMute(id, uid);
      logger.info('Mute initiated via API', { lobbyId: id, userId: uid });
      res.json(result);
    } catch (err) {
      logger.error('Failed to initiate mute', { error: err as Error, lobbyId: id });
      res.status(500).json({ error: 'Failed to initiate mute' });
    }
  });

  router.post('/api/v1/lobby/:id/unmute', auth, (req: Request, res: Response) => {
    const { id } = req.params as { id: string };
    const uid = req.user!.id;
    const { action } = req.body as { action: 'request' | 'consent' };

    try {
      let result;

      if (action === 'request') {
        result = muteService.requestUnmute(id, uid);
      } else if (action === 'consent') {
        result = muteService.registerConsent(id, uid);
      } else {
        return res.status(400).json({ error: 'Invalid action. Must be "request" or "consent".' });
      }

      logger.info('Unmute action via API', { lobbyId: id, userId: uid, action });
      res.json(result);
    } catch (err) {
      logger.error('Failed to process unmute action', { error: err as Error, lobbyId: id });
      res.status(500).json({ error: 'Failed to process unmute action' });
    }
  });

  router.get('/api/v1/lobby/:id/mute/status', auth, (req: Request, res: Response) => {
    const { id } = req.params as { id: string };

    try {
      const status = muteService.getState(id);
      if (!status) {
        return res.json({
          muted: false,
          awaitingConsent: false,
          initiatorId: '',
          consentedUserIds: [],
          pendingUserIds: [],
        });
      }
      res.json(status);
    } catch (err) {
      logger.error('Failed to get mute status', { error: err as Error, lobbyId: id });
      res.status(500).json({ error: 'Failed to get mute status' });
    }
  });

  return router;
}
