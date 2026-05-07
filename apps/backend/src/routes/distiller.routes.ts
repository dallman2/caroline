import { Router } from 'express';
import { SyncService, type DistillerToolCall } from '../services/sync.service';
import { logger, validateToolCall, type ValidatedToolCall } from '@caroline/shared';

export function createDistillerRouter(syncService: SyncService) {
  const router = Router();
  const INTERNAL_PSK = process.env['DISTILLER_PSK'] || 'caroline-internal-secret';

  /**
   * Internal endpoint for the Distiller service to push whiteboard updates.
   */
  router.post('/lobby/:id/distill', async (req, res) => {
    const lobbyId = req.params['id']!;
    const psk = req.headers['x-distiller-psk'];

    if (psk !== INTERNAL_PSK) {
      logger.warn('Unauthorized distillation attempt', { lobbyId });
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { toolCalls } = req.body as { toolCalls: DistillerToolCall[] };

    if (!toolCalls || !Array.isArray(toolCalls)) {
      return res.status(400).json({ error: 'Invalid toolCalls' });
    }

    // Sanity Layer: validate and coerce using distiller Zod schemas
    const validCalls: DistillerToolCall[] = toolCalls
      .map(call => validateToolCall(call.name, call.args as Record<string, unknown>))
      .filter((result): result is Extract<ValidatedToolCall, { success: true }> => result.success)
      .map(result => ({ name: result.name, args: result.data as Record<string, unknown> }));

    if (validCalls.length === 0) {
      return res.status(400).json({ error: 'No valid tool calls provided' });
    }

    try {
      await syncService.applyDistillation(lobbyId, validCalls);
      res.status(200).json({ status: 'applied', count: validCalls.length });
    } catch (error) {
      logger.error('Failed to apply distillation', { error: error as Error, lobbyId });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Internal endpoint for the Distiller to get the current whiteboard snapshot.
   */
  router.get('/lobby/:id/snapshot', async (req, res) => {
    const lobbyId = req.params['id']!;
    const psk = req.headers['x-distiller-psk'];

    if (psk !== INTERNAL_PSK) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
      const doc = await syncService.getSnapshot(lobbyId);
      res.json(doc);
    } catch (error) {
      logger.error('Failed to fetch snapshot for distiller', { error: error as Error, lobbyId });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
