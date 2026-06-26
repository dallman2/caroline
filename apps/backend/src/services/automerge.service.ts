import * as Automerge from '@automerge/automerge';
import { logger, LobbyDoc } from '@caroline/shared';
import { LobbyRepository } from '../db/lobby.repository';

export interface HistoricalSnapshot {
  date: string;
  snapshot: string; // Base64
}

export type MaintenanceLockProvider = (lobbyId: string) => Promise<() => void>;

export class AutomergeService {
  private lobbyRepo: LobbyRepository;
  private maintenanceLockProvider?: MaintenanceLockProvider;

  constructor(
    lobbyRepo?: LobbyRepository,
    maintenanceLockProvider?: MaintenanceLockProvider
  ) {
    this.lobbyRepo = lobbyRepo || new LobbyRepository();
    this.maintenanceLockProvider = maintenanceLockProvider;
  }

  /**
   * Enforces the 5-lobby limit per user.
   */
  async canCreateLobby(userId: string): Promise<boolean> {
    const lobbyCount = await this.lobbyRepo.countByCreator(userId);
    return lobbyCount < 5;
  }

  /**
   * Performs daily maintenance:
   * 1. Compacts the master doc (simulating 48h history window).
   * 2. Shifts the rolling history: Adds a daily snapshot, deletes anything older than 7 days total.
   */
  async rotateSnapshots(lobbyId: string): Promise<void> {
    try {
      const lobby = await this.lobbyRepo.findById(lobbyId);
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
      await this.lobbyRepo.update(lobbyId, { 
        snapshotHistory: updatedHistory 
      });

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
   * Acquires the maintenance lock if available to serialize against concurrent persistDirtyDocs.
   */
  async compactMaster(lobbyId: string): Promise<void> {
    const unlock = this.maintenanceLockProvider
      ? await this.maintenanceLockProvider(lobbyId)
      : undefined;

    try {
      const lobby = await this.lobbyRepo.findById(lobbyId);
      if (!lobby || !lobby.automergeSnapshot) return;

      const binary = Buffer.from(lobby.automergeSnapshot, 'base64');
      const doc = Automerge.load(binary);
      
      // Automerge.save() squashes the change log into a single snapshot
      const squashed = Automerge.save(doc);
      const base64 = Buffer.from(squashed).toString('base64');

      await this.lobbyRepo.update(lobbyId, { automergeSnapshot: base64 });
      logger.info('Compacted master Automerge document', { lobbyId });
    } finally {
      if (unlock) unlock();
    }
  }

  /**
   * Saves a document snapshot to the database.
   */
  async saveSnapshot(lobbyId: string, doc: Automerge.Doc<LobbyDoc>): Promise<void> {
    const binary = Automerge.save(doc);
    const base64 = Buffer.from(binary).toString('base64');

    await this.lobbyRepo.update(lobbyId, { 
      automergeSnapshot: base64
    });
    logger.debug('Saved Automerge snapshot', { lobbyId });
  }

  /**
   * Loads a document snapshot from the database.
   */
  async loadSnapshot(lobbyId: string): Promise<Automerge.Doc<LobbyDoc> | null> {
    const lobby = await this.lobbyRepo.findById(lobbyId);
    if (!lobby || !lobby.automergeSnapshot) {
      logger.debug('No snapshot found for lobby', { lobbyId });
      return null;
    }

    const binary = Buffer.from(lobby.automergeSnapshot, 'base64');
    logger.debug('Loaded Automerge snapshot', { lobbyId });
    return Automerge.load(binary) as Automerge.Doc<LobbyDoc>;
  }

  /**
   * Starts a background maintenance loop for all lobbies.
   */
  startMaintenanceLoop() {
    // Run maintenance every 24 hours
    setInterval(async () => {
      logger.info('Starting daily Automerge maintenance');
      try {
        const allLobbies = await this.lobbyRepo.findAll();
        for (const lobby of allLobbies) {
          await this.rotateSnapshots(lobby.id);
          await this.compactMaster(lobby.id);
        }
      } catch (error) {
        logger.error('Maintenance loop failed', { error: error as Error });
      }
    }, 24 * 60 * 60 * 1000);
  }

  /**
   * Sets a lock provider for serializing maintenance ops against concurrent mutations.
   * Wired after SyncService is constructed (which depends on AutomergeService).
   */
  setMaintenanceLockProvider(provider: MaintenanceLockProvider): void {
    this.maintenanceLockProvider = provider;
  }
}
