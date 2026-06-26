import { Router } from 'express';
import { SyncService, type DistillerToolCall } from '../services/sync.service';
import { logger } from '@caroline/shared';
import { validateToolCall } from '@caroline/shared/node';

export function createDistillerRouter(syncService: SyncService) {
  const router = Router();
  const INTERNAL_PSK = process.env['DISTILLER_PSK'];
  if (!INTERNAL_PSK) {
    throw new Error('DISTILLER_PSK environment variable is required');
  }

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

    interface RawToolCall {
      name: string;
      args: Record<string, unknown>;
    }

    const { toolCalls } = req.body as { toolCalls: RawToolCall[] };

    if (!toolCalls || !Array.isArray(toolCalls)) {
      return res.status(400).json({ error: 'Invalid toolCalls' });
    }

    const results = toolCalls.map(call => {
      const result = validateToolCall(call.name, call.args);
      return { name: call.name, ...result };
    });

    const validCalls: DistillerToolCall[] = [];
    for (const r of results) {
      if (r.success) {
        if (r.warnings?.length) {
          logger.warn('Coerced distiller tool call', {
            lobbyId,
            name: r.name,
            warnings: r.warnings,
          });
        }
        validCalls.push({ name: r.name, args: r.data });
      } else {
        logger.warn('Distiller tool call failed validation', {
          lobbyId,
          name: 'name' in r ? r.name : 'unknown',
          error: { message: 'error' in r && r.error ? r.error : 'unspecified error' },
        });
      }
    }

    if (validCalls.length === 0) {
      const failures = results.map(r => ({
        name: 'name' in r ? r.name : undefined,
        success: r.success,
        ...('error' in r && r.error ? { error: r.error } : {}),
        ...('warnings' in r && r.warnings ? { warnings: r.warnings } : {}),
      }));
      logger.warn('All tool calls failed validation', { lobbyId, failures });
      return res.status(400).json({
        error: 'No valid tool calls provided',
        failures,
      });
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
