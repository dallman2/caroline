import { db } from './client';
import { lobbies, lobbyMemberships } from './schema';
import { eq, count, and, isNull } from 'drizzle-orm';

export class LobbyRepository {
  async findById(id: string) {
    const [lobby] = await db.select().from(lobbies).where(eq(lobbies.id, id));
    return lobby || null;
  }

  async isMember(lobbyId: string, userId: string): Promise<boolean> {
    const [membership] = await db.select()
      .from(lobbyMemberships)
      .where(and(
        eq(lobbyMemberships.lobbyId, lobbyId),
        eq(lobbyMemberships.userId, userId),
        isNull(lobbyMemberships.revokedAt),
      ));
    return !!membership;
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

  async findByMember(userId: string) {
    return await db.select({
      id: lobbies.id,
      name: lobbies.name,
      creatorId: lobbies.creatorId,
      createdAt: lobbies.createdAt,
      updatedAt: lobbies.updatedAt,
    })
      .from(lobbies)
      .innerJoin(lobbyMemberships, eq(lobbies.id, lobbyMemberships.lobbyId))
      .where(eq(lobbyMemberships.userId, userId));
  }

  async create(data: { name?: string; creatorId: string }) {
    return await db.transaction(async (tx) => {
      const [lobby] = await tx.insert(lobbies)
        .values(data)
        .returning();
      
      if (!lobby) throw new Error('Failed to create lobby');

      await tx.insert(lobbyMemberships)
        .values({
          lobbyId: lobby.id,
          userId: data.creatorId,
          role: 'owner',
        });

      return lobby;
    });
  }

  async addMember(lobbyId: string, userId: string, role: 'member' | 'owner' = 'member') {
    try {
      await db.insert(lobbyMemberships)
        .values({ lobbyId, userId, role });
    } catch {
      // Ignore duplicate membership errors — user is already a member
    }
  }

  async update(id: string, data: Partial<typeof lobbies.$inferInsert>) {
    await db.update(lobbies)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(lobbies.id, id));
  }

  async delete(id: string) {
    await db.delete(lobbies).where(eq(lobbies.id, id));
  }
}
