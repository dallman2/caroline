import { db } from './client';
import { lobbies } from './schema';
import { eq, count } from 'drizzle-orm';

export class LobbyRepository {
  async findById(id: string) {
    const [lobby] = await db.select().from(lobbies).where(eq(lobbies.id, id));
    return lobby || null;
  }

  async findAll() {
    return await db.select().from(lobbies);
  }

  async countByCreator(creatorId: string) {
    const [result] = await db.select({ value: count() })
      .from(lobbies)
      .where(eq(lobbies.creatorId, creatorId));
    return Number(result?.value || 0);
  }

  async update(id: string, data: Partial<typeof lobbies.$inferInsert>) {
    await db.update(lobbies)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(lobbies.id, id));
  }
}
