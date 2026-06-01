import { Router } from 'express';
import { logger } from '@caroline/shared';
import type { SyncService } from '../services/sync.service';

export function createCanvasRoutes(syncService: SyncService): Router {
  const router = Router();

  router.post('/api/v1/lobby/:id/promote', async (req, res) => {
    const { id: lobbyId } = req.params;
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
      ]);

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
