import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as Automerge from '@automerge/automerge';
import { AutomergeService } from './automerge.service';
import type { LobbyRepository } from '../db/lobby.repository';
import type { LobbyDoc } from '@caroline/shared';

describe('AutomergeService', () => {
  let automergeService: AutomergeService;
  let mockLobbyRepo = {} as Record<'countByCreator' | 'findById' | 'findAll' | 'update', ReturnType<typeof vi.fn>>;

  const LOBBY_ID = 'lobby-123';
  const doc = Automerge.init<{ text: string }>();
  const updatedDoc = Automerge.change(doc, (d) => {
    d.text = 'hello';
  });
  const binary = Automerge.save(updatedDoc);
  const base64 = Buffer.from(binary).toString('base64');

  beforeEach(() => {
    mockLobbyRepo = {
      findById: vi.fn(),
      findAll: vi.fn(),
      countByCreator: vi.fn(),
      update: vi.fn()
    };
    automergeService = new AutomergeService(mockLobbyRepo as unknown as LobbyRepository);
  });

  describe('Lobby Creation Limits', () => {
    it('should allow creation if count < 5', async () => {
      mockLobbyRepo.countByCreator.mockResolvedValue(4);
      const canCreate = await automergeService.canCreateLobby('user-1');
      expect(canCreate).toBe(true);
    });

    it('should deny creation if count >= 5', async () => {
      mockLobbyRepo.countByCreator.mockResolvedValue(5);
      const canCreate = await automergeService.canCreateLobby('user-1');
      expect(canCreate).toBe(false);
    });
  });

  describe('Snapshot Management', () => {
    it('should load a snapshot correctly', async () => {
      mockLobbyRepo.findById.mockResolvedValue({
        id: LOBBY_ID,
        automergeSnapshot: base64
      });

      const loadedDoc = await automergeService.loadSnapshot(LOBBY_ID);
      expect(loadedDoc).toBeDefined();
      expect((loadedDoc as { text?: string }).text).toBe('hello');
    });

    it('should save a snapshot correctly', async () => {
      await automergeService.saveSnapshot(LOBBY_ID, updatedDoc as unknown as Automerge.Doc<LobbyDoc>);

      expect(mockLobbyRepo.update).toHaveBeenCalledWith(LOBBY_ID, {
        automergeSnapshot: base64
      });
    });

    it('should rotate snapshots and maintain history', async () => {
      const history = [
        { date: 'old-date', snapshot: 'old-snapshot' }
      ];
      mockLobbyRepo.findById.mockResolvedValue({
        id: LOBBY_ID,
        automergeSnapshot: base64,
        snapshotHistory: history
      });

      await automergeService.rotateSnapshots(LOBBY_ID);

      expect(mockLobbyRepo.update).toHaveBeenCalledWith(LOBBY_ID, {
        snapshotHistory: expect.arrayContaining([
          expect.objectContaining({ snapshot: base64 }),
          expect.objectContaining({ snapshot: 'old-snapshot' })
        ])
      });
      
      const updateCall = mockLobbyRepo.update.mock.calls[0]![1];
      expect(updateCall.snapshotHistory).toHaveLength(2);
    });

    it('should compact the master document', async () => {
      mockLobbyRepo.findById.mockResolvedValue({
        id: LOBBY_ID,
        automergeSnapshot: base64
      });

      await automergeService.compactMaster(LOBBY_ID);

      expect(mockLobbyRepo.update).toHaveBeenCalledWith(LOBBY_ID, {
        automergeSnapshot: expect.any(String)
      });
    });
  });
});
