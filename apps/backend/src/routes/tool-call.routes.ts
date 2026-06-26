import { Router, Request, Response } from 'express';
import { SyncService, type DistillerToolCall } from '../services/sync.service';
import { logger } from '@caroline/shared';
import { validateToolCall } from '@caroline/shared/node';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { createLobbyMembershipMiddleware } from '../middleware/lobby-membership';
import type { AuthService } from '../services/auth.service';
import { LobbyRepository } from '../db/lobby.repository';

export function createToolCallRoutes(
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
  router.post('/lobby/:id/tool-call', ...middlewares as any, async (req: Request, res: Response) => {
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

    const { name, args } = req.body as { name: string; args: Record<string, unknown> };
    if (!name || typeof name !== 'string' || !args || typeof args !== 'object') {
      res.status(400).json({ error: 'Missing or invalid name or args' });
      return;
    }

    const validation = validateToolCall(name, args);
    if (!validation.success) {
      const error = ('error' in validation ? validation.error : undefined) ?? 'unspecified error';
      logger.warn('WebMCP tool call failed validation', {
        lobbyId, userId, name, error: { message: error },
      });
      res.status(400).json({ error: 'Tool call validation failed', details: error });
      return;
    }

    if (validation.warnings?.length) {
      logger.warn('Coerced WebMCP tool call', {
        lobbyId, userId, name, warnings: validation.warnings,
      });
    }

    const call: DistillerToolCall = { name, args: validation.data };

    try {
      await syncService.applyDistillation(lobbyId, [call], 'webmcp');
      logger.info('Applied WebMCP tool call', { lobbyId, userId, name });
      res.status(200).json({ status: 'applied' });
    } catch (err) {
      logger.error('Failed to apply WebMCP tool call', {
        lobbyId, userId, name,
        error: { message: err instanceof Error ? err.message : String(err) },
      });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
