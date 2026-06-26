import { Router, Request, Response } from 'express';
import { logger } from '@caroline/shared';
import type { SyncService } from '../services/sync.service';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { createLobbyMembershipMiddleware } from '../middleware/lobby-membership';
import type { AuthService } from '../services/auth.service';
import { LobbyRepository } from '../db/lobby.repository';

const MAX_BODY_SIZE = 5 * 1024 * 1024; // 5MB
const RATE_LIMIT_WINDOW_MS = 10_000; // 10s cooldown per lobby
const rateLimitMap = new Map<string, number>();

export function createCanvasRoutes(
  syncService: SyncService,
  authService?: AuthService,
  lobbyRepository = new LobbyRepository()
): Router {
  const router = Router();
  const authMiddleware = authService ? createAuthMiddleware(authService) : undefined;
  const requireMembership = createLobbyMembershipMiddleware(lobbyRepository);

  const middlewares: Array<(req: Request, res: Response, next: () => void) => void> = [];
  if (authMiddleware) middlewares.push(authMiddleware);
  middlewares.push(requireMembership);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  router.post('/lobby/:id/promote', ...middlewares as any, async (req: Request, res: Response) => {
    const lobbyId = req.params['id'];
    if (!lobbyId) {
      res.status(400).json({ error: 'Missing lobby ID' });
      return;
    }

    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const rawBodySize = JSON.stringify(req.body).length;
    if (rawBodySize > MAX_BODY_SIZE) {
      logger.warn('Promote body too large', { lobbyId, userId, size: rawBodySize });
      res.status(413).json({ error: 'Request body too large' });
      return;
    }

    const cooldown = rateLimitMap.get(lobbyId);
    const now = Date.now();
    if (cooldown && now - cooldown < RATE_LIMIT_WINDOW_MS) {
      logger.warn('Rate limiting promote request', { lobbyId, userId });
      res.status(429).json({ error: 'Too many requests', retryAfterMs: RATE_LIMIT_WINDOW_MS - (now - cooldown) });
      return;
    }
    rateLimitMap.set(lobbyId, now);

    const { bounds, imageDataUrl, sourceShapeIds } = req.body as {
      bounds: { x: number; y: number; w: number; h: number };
      imageDataUrl: string;
      sourceShapeIds?: string[];
    };

    if (!bounds || !imageDataUrl) {
      res.status(400).json({ error: 'Missing bounds or imageDataUrl' });
      return;
    }

    try {
      await syncService.applyDistillation(lobbyId, [
        {
          name: 'create_shape',
          args: {
            intent: 'canvas_image_promotion',
            shape: {
              _type: 'image',
              shapeId: `promoted-${Date.now()}`,
              x: bounds.x,
              y: bounds.y,
              w: bounds.w,
              h: bounds.h,
              url: imageDataUrl,
              color: 'black',
              fill: 'none',
              note: '',
            },
          },
        },
      ], 'webmcp');

      logger.info('Promoted canvas region', {
        lobbyId,
        bounds,
        sourceShapeCount: sourceShapeIds?.length ?? 0,
      });

      res.status(200).json({ ok: true });
    } catch (err) {
      logger.error('Failed to promote canvas region', {
        lobbyId,
        error: { message: err instanceof Error ? err.message : String(err) },
      });
      res.status(500).json({ error: 'Failed to promote region' });
    }
  });

  return router;
}
