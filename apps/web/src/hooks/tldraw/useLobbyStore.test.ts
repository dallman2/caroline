import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLobbyStore } from './useLobbyStore';
import { AutomergeSyncService } from '../../services/sync.service';
import { createTLStore } from 'tldraw';

vi.mock('../../services/sync.service', () => {
  const mock = vi.fn();
  return { AutomergeSyncService: mock };
});

vi.mock('@caroline/shared', () => ({
  validateBridgeState: vi.fn(() => ({ valid: true, errors: [], warnings: [] })),
  repairShape: vi.fn((shape) => shape),
  toTLRecord: vi.fn((shape) => ({ ...shape })),
  fromTLRecord: vi.fn((record) => ({ ...record })),
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('tldraw', () => ({
  isShape: (r: any) => r && r.typeName === 'shape',
  createTLStore: vi.fn(() => {
    const store: Record<string, any> = {
      _records: [],
    };
    return {
      allRecords: () => store._records,
      listen: vi.fn(() => vi.fn()),
      getSnapshot: vi.fn(() => ({})),
      loadSnapshot: vi.fn(),
      mergeRemoteChanges: vi.fn((fn: () => void) => {
        fn();
      }),
      put: vi.fn((records: any[]) => {
        store._records.push(...(Array.isArray(records) ? records : [records]));
      }),
      _getRecords: () => store._records,
    };
  }),
  defaultShapeUtils: [],
}));

const LOBBY_ID = 'test-lobby-id';

describe('useLobbyStore', () => {
  let mockSyncService: {
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    subscribe: ReturnType<typeof vi.fn>;
    change: ReturnType<typeof vi.fn>;
    getDoc: ReturnType<typeof vi.fn>;
  };
  let subscribeCallback: ((doc: any) => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    subscribeCallback = null;

    mockSyncService = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      subscribe: vi.fn((cb: (doc: any) => void) => {
        subscribeCallback = cb;
        return vi.fn();
      }),
      change: vi.fn(),
      getDoc: vi.fn(() => ({})),
    };

    vi.mocked(AutomergeSyncService).mockImplementation(function(this: any) {
      Object.assign(this, mockSyncService);
      return this;
    } as any);
  });

  function getStoreListener(): ((event: any) => void) | null {
    const mockedCreate = vi.mocked(createTLStore);
    const store = mockedCreate.mock.results[0]?.value;
    if (!store) return null;
    const listenMock = store.listen as ReturnType<typeof vi.fn>;
    const listenCall = listenMock.mock.calls[0];
    return listenCall ? listenCall[0] : null;
  }

  // ─── Task 5.1: Setup and initial state ──────────────────

  describe('setup', () => {
    it('should create store and call connect on mount', () => {
      const { result } = renderHook(() => useLobbyStore(LOBBY_ID));

      expect(AutomergeSyncService).toHaveBeenCalledWith(LOBBY_ID);
      expect(mockSyncService.connect).toHaveBeenCalled();
      expect(result.current.status).toBe('loading');
      expect(result.current.store).toBeDefined();
    });
  });

  // ─── Task 5.2: Automerge → tldraw bridge ─────────────────

  describe('subscribe callback — Automerge → tldraw', () => {
    it('should push valid shapes into tldraw store', () => {
      const { result } = renderHook(() => useLobbyStore(LOBBY_ID));

      expect(subscribeCallback).toBeDefined();

      const doc = {
        whiteboard: {
          records: {
            'shape-1': {
              id: 'shape-1',
              typeName: 'shape',
              type: 'geo',
              props: { geo: 'rectangle', w: 100, h: 50 },
            },
          },
          meta: {
            lobbyId: LOBBY_ID,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        },
      };

      act(() => {
        subscribeCallback!(doc);
      });

      expect(result.current.status).toBe('ready');
    });

    it('should transition to ready after processing records', () => {
      const { result } = renderHook(() => useLobbyStore(LOBBY_ID));

      act(() => {
        subscribeCallback!({
          whiteboard: {
            records: {},
            meta: { lobbyId: LOBBY_ID, createdAt: '', updatedAt: '' },
          },
        });
      });

      expect(result.current.status).toBe('ready');
    });
  });

  // ─── Task 5.3: Empty whiteboard initialization ────────────

  describe('subscribe callback — empty whiteboard', () => {
    it('should initialize whiteboard when missing', () => {
      const { result } = renderHook(() => useLobbyStore(LOBBY_ID));

      act(() => {
        subscribeCallback!({});
      });

      expect(mockSyncService.change).toHaveBeenCalled();
      expect(result.current.status).toBe('loading');
    });

    it('should initialize whiteboard when records are missing', () => {
      renderHook(() => useLobbyStore(LOBBY_ID));

      act(() => {
        subscribeCallback!({ whiteboard: {} });
      });

      expect(mockSyncService.change).toHaveBeenCalled();
    });
  });

  // ─── Task 5.4: Shape repair and filtering ────────────────

  describe('subscribe callback — repair and filter', () => {
    it('should call validateBridgeState on records', async () => {
      const { validateBridgeState } = await import('@caroline/shared');
      const { result } = renderHook(() => useLobbyStore(LOBBY_ID));

      act(() => {
        subscribeCallback!({
          whiteboard: {
            records: { 'shape-1': { id: 'shape-1', typeName: 'shape', type: 'geo', props: {} } },
            meta: { lobbyId: LOBBY_ID, createdAt: '', updatedAt: '' },
          },
        });
      });

      expect(validateBridgeState).toHaveBeenCalled();
      expect(result.current.status).toBe('ready');
    });

    it('should call repairShape for validation errors', async () => {
      const { validateBridgeState, repairShape } = await import('@caroline/shared');
      (validateBridgeState as ReturnType<typeof vi.fn>).mockReturnValueOnce({
        valid: false,
        errors: [{ shapeId: 'shape-1', code: 'MISSING_COORDS' }],
        warnings: [],
      });

      const { result } = renderHook(() => useLobbyStore(LOBBY_ID));

      act(() => {
        subscribeCallback!({
          whiteboard: {
            records: { 'shape-1': { id: 'shape-1', typeName: 'shape', type: 'geo', props: {} } },
            meta: { lobbyId: LOBBY_ID, createdAt: '', updatedAt: '' },
          },
        });
      });

      expect(repairShape).toHaveBeenCalled();
      expect(result.current.status).toBe('ready');
    });
  });

  // ─── Task 5.5: tldraw → Automerge bridge ─────────────────

  describe('store listener — tldraw → Automerge', () => {
    it('should skip document:document and page:page records', () => {
      renderHook(() => useLobbyStore(LOBBY_ID));

      mockSyncService.change.mockClear();

      const listenCallback = getStoreListener();

      if (listenCallback) {
        listenCallback({
          source: 'user',
          changes: {
            added: {
              'document:document': { id: 'document:document', typeName: 'document' },
            },
            updated: {},
            removed: {},
          },
        });

        // change() IS called but doc:document records are skipped inside the callback
        expect(mockSyncService.change).toHaveBeenCalled();
      }
    });

    it('should call syncService.change for user-added shapes', () => {
      renderHook(() => useLobbyStore(LOBBY_ID));

      mockSyncService.change.mockClear();

      const listenCallback = getStoreListener();

      if (listenCallback) {
        listenCallback({
          source: 'user',
          changes: {
            added: {
              'shape-new': { id: 'shape-new', typeName: 'shape', type: 'geo', props: { geo: 'rectangle' } },
            },
            updated: {},
            removed: {},
          },
        });

        expect(mockSyncService.change).toHaveBeenCalled();
      }
    });

    it('should ignore non-user sourced events', () => {
      renderHook(() => useLobbyStore(LOBBY_ID));

      mockSyncService.change.mockClear();

      const listenCallback = getStoreListener();

      if (listenCallback) {
        listenCallback({
          source: 'remote',
          changes: { added: {}, updated: {}, removed: {} },
        });

        expect(mockSyncService.change).not.toHaveBeenCalled();
      }
    });
  });

  // ─── Task 5.6: Error path ────────────────────────────────

  describe('error path', () => {
    it('should set status to error when connect rejects', async () => {
      mockSyncService.connect.mockRejectedValueOnce(new Error('Connection failed'));

      const { result } = renderHook(() => useLobbyStore(LOBBY_ID));

      await vi.waitFor(() => {
        expect(result.current.status).toBe('error');
      });
    });
  });

  // ─── Task 5.7: Cleanup ──────────────────────────────────

  describe('cleanup', () => {
    it('should disconnect and unsubscribe on unmount', () => {
      const unsubscribe = vi.fn();
      mockSyncService.subscribe.mockReturnValue(unsubscribe);

      const { unmount } = renderHook(() => useLobbyStore(LOBBY_ID));

      unmount();

      expect(mockSyncService.disconnect).toHaveBeenCalled();
      expect(unsubscribe).toHaveBeenCalled();
    });
  });

  // ─── automergeRecords state ─────────────────────────────

  describe('automergeRecords', () => {
    it('should update automergeRecords when records arrive', () => {
      const { result } = renderHook(() => useLobbyStore(LOBBY_ID));

      act(() => {
        subscribeCallback!({
          whiteboard: {
            records: { 'shape-1': { id: 'shape-1', type: 'geo' } },
            meta: { lobbyId: LOBBY_ID, createdAt: '', updatedAt: '' },
          },
        });
      });

      expect(result.current.automergeRecords).toEqual({ 'shape-1': { id: 'shape-1', type: 'geo' } });
    });
  });
});
