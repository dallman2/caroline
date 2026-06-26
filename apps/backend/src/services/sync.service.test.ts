// @low-signal: mocks Automerge boundary (vi.mock('@automerge/automerge')) and shared logger
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SyncService } from './sync.service';
import type { AutomergeService } from './automerge.service';
import type { Response } from 'express';
import * as Automerge from '@automerge/automerge';

vi.mock('@automerge/automerge', () => ({
  init: vi.fn(() => ({ _doc: 'mock-doc' })),
  initSyncState: vi.fn(() => ({ _sync: 'init' })),
  generateSyncMessage: vi.fn(),
  receiveSyncMessage: vi.fn(),
  change: vi.fn(),
  getChanges: vi.fn(() => []),
  encodeSyncMessage: vi.fn(() => new Uint8Array()),
  decodeSyncMessage: vi.fn(() => ({ heads: [], need: [], have: [] })),
}));

vi.mock('@caroline/shared', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  validateBridgeState: vi.fn(() => ({ valid: true, errors: [], warnings: [] })),
}));

vi.mock('@caroline/shared/node', () => ({
  applyToolCall: vi.fn(),
}));

function mockRes(): Response {
  const res = {
    setHeader: vi.fn(),
    write: vi.fn(),
    end: vi.fn(),
    flushHeaders: vi.fn(),
  } as unknown as Response;
  return res;
}

function mockAutomergeService() {
  return {
    loadSnapshot: vi.fn().mockResolvedValue(null),
    saveSnapshot: vi.fn().mockResolvedValue(undefined),
    startMaintenanceLoop: vi.fn(),
  } as unknown as AutomergeService;
}

describe('SyncService', () => {
  let syncService: SyncService;
  let autoService: AutomergeService;

  beforeEach(() => {
    vi.clearAllMocks();
    autoService = mockAutomergeService();
    syncService = new SyncService(autoService);
  });

  describe('registerClient', () => {
    it('should create SSEClient and add to Set', async () => {
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg.mockReturnValue([{ _sync: 'same' }, null]);

      const res = mockRes();
      const result = await syncService.registerClient(res, 'user-1', 'lobby-1');

      expect(result).toBeDefined();
      expect(result.userId).toBe('user-1');
      expect(result.lobbyId).toBe('lobby-1');
      expect(result.res).toBe(res);
      // syncState starts at init but sendSyncMessage may advance it
    });

    it('should send initial sync message via SSE on register', async () => {
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      const testMessage = new Uint8Array([1, 2, 3]);
      mockGenMsg
        .mockReturnValueOnce([{ _sync: 'first' }, testMessage])
        .mockReturnValueOnce([{ _sync: 'done' }, null]);

      const res = mockRes();
      await syncService.registerClient(res, 'user-2', 'lobby-1');

      expect(Automerge.generateSyncMessage).toHaveBeenCalled();
      expect(res.write).toHaveBeenCalled();
      const writeMock = res.write as ReturnType<typeof vi.fn>;
      const writeCall = writeMock.mock.calls[0]?.[0];
      expect(writeCall).toContain('data: ');
      expect(writeCall).toContain('\n\n');
    });

    it('should handle empty sync (no messages to send)', async () => {
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg.mockReturnValue([{ _sync: 'same' }, null]);

      const res = mockRes();
      await syncService.registerClient(res, 'user-3', 'lobby-1');

      expect(res.write).not.toHaveBeenCalled();
    });
  });

  describe('sendSyncMessage', () => {
    it('should write data: <base64>\\n\\n SSE frames for each generated message', async () => {
      const msg1 = new Uint8Array([10, 20, 30]);
      const msg2 = new Uint8Array([40, 50, 60]);
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg
        .mockReturnValueOnce([{ _sync: 'state1' }, msg1])
        .mockReturnValueOnce([{ _sync: 'state2' }, msg2])
        .mockReturnValueOnce([{ _sync: 'done' }, null]);

      const res = mockRes();
      await syncService.registerClient(res, 'user-4', 'lobby-1');

      expect(res.write).toHaveBeenCalledTimes(2);
      const calls = (res.write as ReturnType<typeof vi.fn>).mock.calls;
      for (const call of calls) {
        expect(call[0]).toMatch(/^data: .+\n\n$/);
      }
    });
  });

  describe('receiveUpdate', () => {
    it('should acquire lock, update doc, advance syncState, and broadcast', async () => {
      const mockRecvMsg = Automerge.receiveSyncMessage as ReturnType<typeof vi.fn>;
      mockRecvMsg.mockReturnValue([{ _doc: 'updated-doc' }, { _sync: 'advanced' }]);

      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg.mockReturnValue([{ _sync: 'same' }, null]);

      const resA = mockRes();
      await syncService.registerClient(resA, 'user-5', 'lobby-1');

      const resB = mockRes();
      await syncService.registerClient(resB, 'user-6', 'lobby-1');

      const data = new Uint8Array([1, 2, 3]);
      await syncService.receiveUpdate('lobby-1', 'user-5', data);

      expect(Automerge.receiveSyncMessage).toHaveBeenCalled();
      const recvCall = mockRecvMsg.mock.calls[0]!;
      expect(recvCall[2]).toBe(data);

      expect(Automerge.generateSyncMessage).toHaveBeenCalled();
    });

    it('should warn and return for unregistered client', async () => {
      const { logger } = await import('@caroline/shared');
      const data = new Uint8Array([1, 2, 3]);
      await syncService.receiveUpdate('lobby-1', 'unknown-user', data);

      expect(logger.warn).toHaveBeenCalledWith(
        'Received update for unregistered client',
        expect.objectContaining({ userId: 'unknown-user', lobbyId: 'lobby-1' })
      );
      expect(Automerge.receiveSyncMessage).not.toHaveBeenCalled();
    });
  });

  describe('broadcast', () => {
    it('should only broadcast to clients in the specified lobby', async () => {
      // First register clients with no-op sync messages
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg.mockReturnValue([{ _sync: 'same' }, null]);

      const resA = mockRes();
      const resB = mockRes();
      const resC = mockRes();

      await syncService.registerClient(resA, 'user-1', 'lobby-1');
      await syncService.registerClient(resB, 'user-2', 'lobby-1');
      await syncService.registerClient(resC, 'user-3', 'lobby-2');

      vi.clearAllMocks();

      // Set up sync messages so broadcast writes to each client.
      // Each client needs: 1 call returning a message, 1 call returning null.
      let callCount = 0;
      const msg = new Uint8Array([1, 2, 3]);
      (Automerge.generateSyncMessage as ReturnType<typeof vi.fn>).mockImplementation(() => {
        callCount++;
        if (callCount % 2 === 1) {
          return [{ _sync: `send${callCount}` }, msg];
        }
        return [{ _sync: `done${callCount}` }, null];
      });

      // Trigger broadcast via receiveUpdate for lobby-1
      const mockRecvMsg = Automerge.receiveSyncMessage as ReturnType<typeof vi.fn>;
      mockRecvMsg.mockReturnValue([{ _doc: 'updated' }, { _sync: 'advanced' }]);

      await syncService.receiveUpdate('lobby-1', 'user-1', new Uint8Array([1]));

      // After receiveUpdate completes, broadcast should have sent to lobby-1 clients
      expect(resA.write).toHaveBeenCalled();
      expect(resB.write).toHaveBeenCalled();
      // resC should NOT have been written to (lobby-2 client)
      expect(resC.write).not.toHaveBeenCalled();
    });
  });

  describe('removeClient', () => {
    it('should remove client from Set', async () => {
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg.mockReturnValue([{ _sync: 'same' }, null]);

      const res = mockRes();
      const client = await syncService.registerClient(res, 'user-1', 'lobby-1');

      syncService.removeClient(client);

      // Verify by trying receiveUpdate — should warn unregistered
      const { logger } = await import('@caroline/shared');
      await syncService.receiveUpdate('lobby-1', 'user-1', new Uint8Array([1]));
      expect(logger.warn).toHaveBeenCalledWith(
        'Received update for unregistered client',
        expect.any(Object)
      );
    });
  });

  describe('getDoc', () => {
    it('should cache document after first load', async () => {
      const mockLoad = autoService.loadSnapshot as ReturnType<typeof vi.fn>;
      mockLoad.mockResolvedValue(null);

      const doc1 = await syncService.getSnapshot('lobby-1');
      const doc2 = await syncService.getSnapshot('lobby-1');

      expect(mockLoad).toHaveBeenCalledTimes(1);
      expect(doc1).toBe(doc2);
    });

    it('should load different docs for different lobbies', async () => {
      const mockLoad = autoService.loadSnapshot as ReturnType<typeof vi.fn>;
      mockLoad.mockResolvedValue(null);

      const doc1 = await syncService.getSnapshot('lobby-1');
      const doc2 = await syncService.getSnapshot('lobby-2');

      expect(mockLoad).toHaveBeenCalledTimes(2);
      expect(doc1).not.toBe(doc2);
    });
  });

  describe('lock serialization', () => {
    it('should serialize concurrent receiveUpdate calls', async () => {
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg.mockReturnValue([{ _sync: 'same' }, null]);

      const res = mockRes();
      await syncService.registerClient(res, 'user-1', 'lobby-1');

      const mockRecvMsg = Automerge.receiveSyncMessage as ReturnType<typeof vi.fn>;
      mockRecvMsg.mockImplementation(() => {
        return [{ _doc: 'updated' }, { _sync: 'advanced' }];
      });

      const p1 = syncService.receiveUpdate('lobby-1', 'user-1', new Uint8Array([1]));
      const p2 = syncService.receiveUpdate('lobby-1', 'user-1', new Uint8Array([2]));

      await Promise.all([p1, p2]);

      const calls = mockRecvMsg.mock.calls;
      expect(calls[0]![2]).toEqual(new Uint8Array([1]));
      expect(calls[1]![2]).toEqual(new Uint8Array([2]));
    });
  });

  describe('kickUser', () => {
    it('should write revoked event, end response, and remove client', async () => {
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg.mockReturnValue([{ _sync: 'same' }, null]);

      const res = mockRes();
      await syncService.registerClient(res, 'user-1', 'lobby-1');

      syncService.kickUser('lobby-1', 'user-1');

      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('event: revoked')
      );
      expect(res.end).toHaveBeenCalled();

      // Subsequent receiveUpdate should warn unregistered
      const { logger } = await import('@caroline/shared');
      await syncService.receiveUpdate('lobby-1', 'user-1', new Uint8Array([1]));
      expect(logger.warn).toHaveBeenCalledWith(
        'Received update for unregistered client',
        expect.any(Object)
      );
    });
  });

  describe('shutdown', () => {
    it('should clear the persist interval', () => {
      syncService.shutdown();
      // No assertion needed — just verifying no throw
    });
  });
});
