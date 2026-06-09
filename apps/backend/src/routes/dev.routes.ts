import { Router } from 'express';
import { db } from '../db/client';
import { users } from '../db/schema';
import { eq } from 'drizzle-orm';
import { logger } from '@caroline/shared';

export function createDevRouter(): Router {
  const router = Router();

  router.post('/ensure-user', async (req, res) => {
    try {
      const { id, email, displayName } = req.body as { id: string; email: string; displayName: string };

      if (!id || !email || !displayName) {
        return res.status(400).json({ error: 'id, email, and displayName are required' });
      }

      const existing = await db.query.users.findFirst({
        where: eq(users.id, id),
      });

      if (existing) {
        logger.info('Dev: user already exists', { extra: { userId: id, email } });
        return res.json({ user: existing, created: false });
      }

      const [newUser] = await db.insert(users).values({
        id,
        email,
        displayName,
      }).returning();

      logger.info('Dev: created test user', { extra: { userId: id, email } });
      return res.json({ user: newUser, created: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      logger.error('Dev ensure-user failed', { error: { message } });
      return res.status(500).json({ error: message });
    }
  });

  return router;
}
