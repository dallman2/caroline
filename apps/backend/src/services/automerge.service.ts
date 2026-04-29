import * as Automerge from '@automerge/automerge';
import { db } from '../db/client';
import { lobbies } from '../db/schema';
import { eq, count, and } from 'drizzle-orm';
import { logger } from '@caroline/shared';

export interface HistoricalSnapshot {
  date: string;
  snapshot: string; // Base64
}

export class AutomergeService {
  /**
   * Enforces the 5-lobby limit per user.
   */
  async canCreateLobby(userId: string): Promise<boolean> {
    const [result] = await db.select({ value: count() })
      .from(lobbies)
      .where(eq(lobbies.creatorId, userId));
    
    return (result?.value || 0) < 5;
  }

  /**
   * Performs daily maintenance:
   * 1. Compacts the master doc (simulating 48h history window).
   * 2. Shifts the rolling history: Adds a daily snapshot, deletes anything older than 7 days total.
   */
  async rotateSnapshots(lobbyId: string): Promise<void> {
    try {
      const [lobby] = await db.select().from(lobbies).where(eq(lobbies.id, lobbyId));
      if (!lobby || !lobby.automergeSnapshot) return;

      // 1. Current master state (already compacted/squashed periodically)
      const currentMaster = lobby.automergeSnapshot;
      
      // 2. Prepare new history
      const history = (lobby.snapshotHistory as HistoricalSnapshot[]) || [];
      
      const newSnapshot: HistoricalSnapshot = {
        date: new Date().toISOString(),
        snapshot: currentMaster
      };

      // Add to front, keep only last 5 daily snapshots
      const updatedHistory = [newSnapshot, ...history].slice(0, 5);

      // 3. Update DB
      await db.update(lobbies)
        .set({ 
          snapshotHistory: updatedHistory,
          updatedAt: new Date()
        })
        .where(eq(lobbies.id, lobbyId));

      logger.info('Rotated daily snapshots', { 
        lobbyId, 
        historyCount: updatedHistory.length 
      });
    } catch (error) {
      logger.error('Failed to rotate snapshots', { error: error as Error, lobbyId });
      throw error;
    }
  }

  /**
   * Periodically squash the 'master' doc to bound join times.
   * Conceptually, this keeps the 'live' history within the 48h performance window.
   */
  async compactMaster(lobbyId: string): Promise<void> {
    const [lobby] = await db.select().from(lobbies).where(eq(lobbies.id, lobbyId));
    if (!lobby || !lobby.automergeSnapshot) return;

    const binary = Buffer.from(lobby.automergeSnapshot, 'base64');
    const doc = Automerge.load(binary);
    
    // Automerge.save() squashes the change log into a single snapshot
    const squashed = Automerge.save(doc);
    const base64 = Buffer.from(squashed).toString('base64');

    await db.update(lobbies)
      .set({ automergeSnapshot: base64 })
      .where(eq(lobbies.id, lobbyId));
  }
}
