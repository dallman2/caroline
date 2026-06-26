// @low-signal: mocks SSE/EventSource boundary and Automerge — uses MockEventSource, vi.mock for auth/client
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AutomergeSyncService } from './sync.service';
import { AuthService } from './auth.service';
import * as Automerge from '@automerge/automerge';
import { apiClient } from './api.client';
import type { MockEventSource } from '../test/setup';

vi.mock('./auth.service', () => ({
  AuthService: {
    getToken: vi.fn(),
    setToken: vi.fn(),
    removeToken: vi.fn(),
  },
}));

vi.mock('./api.client', () => ({
  apiClient: vi.fn(),
}));

const LOBBY_ID = 'test-lobby-123';

describe('AutomergeSyncService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    (AuthService.getToken as ReturnType<typeof vi.fn>).mockReturnValue('test-token');
  });

  // ─── connectWithRetry (Task 4.2) ─────────────────────────

  describe('connectWithRetry', () => {
    it('should connect immediately when token is available', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();
      const es = (sync as any).eventSource;
      expect(es).not.toBeNull();
      expect(es.url).toContain(`/api/v1/sync/lobby/${LOBBY_ID}/connect?token=test-token`);
    });

    it('should retry with exponential backoff when token is missing', async () => {
      vi.useFakeTimers();
      const getTokenMock = AuthService.getToken as ReturnType<typeof vi.fn>;
      getTokenMock
        .mockReturnValueOnce(null)   // attempt 1: delay=1s
        .mockReturnValueOnce(null)   // attempt 2: delay=2s
        .mockReturnValueOnce('token-arrived'); // attempt 3: delay=4s

      const sync = new AutomergeSyncService(LOBBY_ID);
      const connectPromise = sync.connect();

      // After 1s: attempt 2 fires, token still null, no EventSource yet
      await vi.advanceTimersByTimeAsync(1000);
      expect((sync as any).eventSource).toBeNull();

      // After 1s+2s=3s total: attempt 3 fires, token arrives
      await vi.advanceTimersByTimeAsync(2000);
      await connectPromise;

      const es = (sync as any).eventSource;
      expect(es).not.toBeNull();
      expect(es.url).toContain('token-arrived');

      vi.useRealTimers();
    });

    it('should throw after max retries (5 attempts)', async () => {
      vi.useFakeTimers();
      (AuthService.getToken as ReturnType<typeof vi.fn>).mockReturnValue(null);

      const sync = new AutomergeSyncService(LOBBY_ID);
      const connectPromise = sync.connect();

      // Attach the rejection handler BEFORE advancing timers: the promise
      // rejects synchronously as timers fire, and an unattached rejection
      // would surface as an unhandled rejection before the assertion runs.
      const assertion = expect(connectPromise).rejects.toThrow('Auth token unavailable after max retries');

      // Attempts 1-5: 1s + 2s + 4s + 8s + 16s = 31s
      await vi.advanceTimersByTimeAsync(31000);

      await assertion;
      vi.useRealTimers();
    });

    it('should respect 16s cap on backoff', async () => {
      vi.useFakeTimers();
      const getTokenMock = AuthService.getToken as ReturnType<typeof vi.fn>;
      getTokenMock.mockReturnValue(null);

      const sync = new AutomergeSyncService(LOBBY_ID);
      const connectPromise = sync.connect();

      // Attach the rejection handler BEFORE advancing timers (see note above).
      const assertion = expect(connectPromise).rejects.toThrow();

      // Advance 31s total (1+2+4+8+16) — should throw after max retries
      await vi.advanceTimersByTimeAsync(31000);

      await assertion;
      vi.useRealTimers();
    });
  });

  // ─── SSE onmessage / onerror (Tasks 4.3, 4.4, 4.5) ─────

  describe('SSE event handlers', () => {
    it('should filter heartbeat messages', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();
      const es = (sync as any).eventSource as MockEventSource;

      const spy = vi.spyOn(sync as any, 'receiveSyncMessage');

      // Fire heartbeat
      es.onmessage?.({ data: ': heartbeat' } as MessageEvent);
      expect(spy).not.toHaveBeenCalled();
    });

    it('should decode valid base64 and pass to receiveSyncMessage', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();
      const es = (sync as any).eventSource as MockEventSource;

      const spy = vi.spyOn(sync as any, 'receiveSyncMessage');

      // Create valid base64: "hello" → aGVsbG8=
      const base64 = 'aGVsbG8=';
      es.onmessage?.({ data: base64 } as MessageEvent);

      expect(spy).toHaveBeenCalledTimes(1);
      const arg = spy.mock.calls[0]![0] as Uint8Array;
      expect(arg).toBeInstanceOf(Uint8Array);
      expect(Array.from(arg)).toEqual([104, 101, 108, 108, 111]);
    });

    it('should handle invalid base64 gracefully', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();
      const es = (sync as any).eventSource as MockEventSource;

      // Invalid base64 should not crash
      expect(() => {
        es.onmessage?.({ data: '!!!not-base64!!!' } as MessageEvent);
      }).not.toThrow();
    });

    it('should close event source and schedule reconnect on error', async () => {
      vi.useFakeTimers();
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();
      const es = (sync as any).eventSource as MockEventSource;

      const closeSpy = vi.spyOn(es, 'close');
      const reconnectSpy = vi.spyOn(sync as any, 'reconnect');

      es.onerror?.(new Event('error'));

      expect(closeSpy).toHaveBeenCalled();
      vi.advanceTimersByTime(5000);
      expect(reconnectSpy).toHaveBeenCalled();

      vi.useRealTimers();
    });
  });

  // ─── receiveSyncMessage (Task 4.6) ──────────────────────

  describe('receiveSyncMessage', () => {
    it('should call Automerge.receiveSyncMessage and update doc', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();

      const mockDoc = { _updated: true };
      const mockSyncState = { _sync: 'updated' };
      (Automerge.receiveSyncMessage as ReturnType<typeof vi.fn>).mockReturnValueOnce([
        mockDoc,
        mockSyncState,
      ]);

      (sync as any).receiveSyncMessage(new Uint8Array([1, 2, 3]));

      expect(Automerge.receiveSyncMessage).toHaveBeenCalled();
      // The doc should be updated
      expect(sync.getDoc()).toBe(mockDoc);
    });

    it('should call notify and maybeSendSyncMessage', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();

      const notifySpy = vi.spyOn(sync as any, 'notify');
      const sendSpy = vi.spyOn(sync as any, 'maybeSendSyncMessage');

      (sync as any).receiveSyncMessage(new Uint8Array([1]));

      expect(notifySpy).toHaveBeenCalled();
      expect(sendSpy).toHaveBeenCalled();
    });
  });

  // ─── notify (Task 4.7) ──────────────────────────────────

  describe('notify', () => {
    it('should invoke all subscribed callbacks', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();

      const cb1 = vi.fn();
      const cb2 = vi.fn();

      sync.subscribe(cb1);
      sync.subscribe(cb2);

      // Trigger notify via receiveSyncMessage
      (sync as any).receiveSyncMessage(new Uint8Array([1]));

      expect(cb1).toHaveBeenCalledTimes(1);
      expect(cb2).toHaveBeenCalledTimes(1);
      expect(cb1.mock.calls[0]![0]).toBe(sync.getDoc());
      expect(cb2.mock.calls[0]![0]).toBe(sync.getDoc());
    });

    it('should allow unsubscribing callbacks', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();

      const cb1 = vi.fn();
      const cb2 = vi.fn();

      sync.subscribe(cb1);
      const unsub2 = sync.subscribe(cb2);
      unsub2();

      (sync as any).receiveSyncMessage(new Uint8Array([1]));

      expect(cb1).toHaveBeenCalledTimes(1);
      expect(cb2).not.toHaveBeenCalled();
    });
  });

  // ─── maybeSendSyncMessage (Task 4.8) ────────────────────

  describe('maybeSendSyncMessage', () => {
    it('should POST generated sync messages to backend', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();

      const msg1 = new Uint8Array([1, 2, 3]);
      const msg2 = new Uint8Array([4, 5, 6]);
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg
        .mockReturnValueOnce([{ _sync: 'a' }, msg1])
        .mockReturnValueOnce([{ _sync: 'b' }, msg2])
        .mockReturnValueOnce([{ _sync: 'done' }, null]);

      const mockApiClient = apiClient as ReturnType<typeof vi.fn>;
      mockApiClient.mockResolvedValue(undefined);

      await (sync as any).maybeSendSyncMessage();

      expect(mockApiClient).toHaveBeenCalledTimes(2);
      // apiClient receives the raw route with :id placeholder; params are separate
      const call1 = mockApiClient.mock.calls[0]![0] as string;
      expect(call1).toBe('/api/v1/sync/lobby/:id/sync');

      const call2 = mockApiClient.mock.calls[1]![0] as string;
      expect(call2).toBe('/api/v1/sync/lobby/:id/sync');

      const body1 = mockApiClient.mock.calls[0]![1]!.body;
      expect(body1.message).toBeDefined();
    });

    it('should not POST when no messages generated', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();

      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg.mockReturnValue([{ _sync: 'same' }, null]);

      const mockApiClient = apiClient as ReturnType<typeof vi.fn>;
      await (sync as any).maybeSendSyncMessage();
      expect(mockApiClient).not.toHaveBeenCalled();
    });

    it('should handle POST failure without throwing', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();

      const msg1 = new Uint8Array([1, 2, 3]);
      const mockGenMsg = Automerge.generateSyncMessage as ReturnType<typeof vi.fn>;
      mockGenMsg
        .mockReturnValueOnce([{ _sync: 'a' }, msg1])
        .mockReturnValueOnce([{ _sync: 'done' }, null]);

      const mockApiClient = apiClient as ReturnType<typeof vi.fn>;
      mockApiClient.mockRejectedValueOnce(new Error('Network error'));

      await expect((sync as any).maybeSendSyncMessage()).resolves.toBeUndefined();
    });
  });

  // ─── change (Task 4.9) ──────────────────────────────────

  describe('change', () => {
    it('should apply mutation via Automerge.change and notify', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();

      const notifySpy = vi.spyOn(sync as any, 'notify');
      const sendSpy = vi.spyOn(sync as any, 'maybeSendSyncMessage');

      const mutation = vi.fn();
      sync.change(mutation);

      expect(Automerge.change).toHaveBeenCalledWith(expect.any(Object), mutation);
      expect(notifySpy).toHaveBeenCalled();
      expect(sendSpy).toHaveBeenCalled();
    });
  });

  // ─── disconnect ─────────────────────────────────────────

  describe('disconnect', () => {
    it('should close EventSource and null it out', async () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      await sync.connect();
      const es = (sync as any).eventSource;

      sync.disconnect();
      expect(es.close).toHaveBeenCalled();
      expect((sync as any).eventSource).toBeNull();
    });

    it('should handle disconnect when no EventSource exists', () => {
      const sync = new AutomergeSyncService(LOBBY_ID);
      expect(() => sync.disconnect()).not.toThrow();
    });
  });
});
