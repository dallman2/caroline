import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SseService } from './sse.service';
import type { SyncService } from './sync.service';
import type { Response } from 'express';

function createMockResponse(): Response {
  const res = {
    write: vi.fn(),
    on: vi.fn(),
    end: vi.fn(),
  } as unknown as Response;
  return res;
}

function createMockSyncService(): SyncService {
  return {
    broadcastEvent: vi.fn(),
    broadcastUtterance: vi.fn(),
    broadcastPeerJoined: vi.fn(),
    broadcastPeerLeft: vi.fn(),
    broadcastPeerProducer: vi.fn(),
    broadcastPeerProducerClosed: vi.fn(),
    replayHistory: vi.fn(),
  } as unknown as SyncService;
}

describe('SseService', () => {
  let sse: SseService;
  let mockSync: SyncService;

  beforeEach(() => {
    mockSync = createMockSyncService();
    sse = new SseService(mockSync);
  });

  describe('addClient', () => {
    it('is a deprecated no-op (clients register through SyncService)', () => {
      const res = createMockResponse();
      // Should not throw — just logs a warning
      sse.addClient('lobby-1', res, 'user-a');
      expect(res.write).not.toHaveBeenCalled();
    });
  });

  describe('broadcast', () => {
    it('delegates to SyncService.broadcastEvent', () => {
      sse.broadcast('lobby-1', 'utterance', { text: 'hello' });
      expect(mockSync.broadcastEvent).toHaveBeenCalledWith(
        'lobby-1',
        'utterance',
        { text: 'hello' },
        undefined
      );
    });

    it('passes excludeUserId through to SyncService', () => {
      sse.broadcast('lobby-1', 'test', { msg: 'hi' }, 'user-a');
      expect(mockSync.broadcastEvent).toHaveBeenCalledWith(
        'lobby-1',
        'test',
        { msg: 'hi' },
        'user-a'
      );
    });

    it('does not throw for lobby with no clients', () => {
      sse.broadcast('empty-lobby', 'test', {});
      expect(mockSync.broadcastEvent).toHaveBeenCalledWith(
        'empty-lobby',
        'test',
        {},
        undefined
      );
    });
  });

  describe('convenience methods', () => {
    it('broadcastPeerJoined delegates to SyncService', () => {
      sse.broadcastPeerJoined('lobby-1', 'user-a', 'Alice');
      expect(mockSync.broadcastPeerJoined).toHaveBeenCalledWith(
        'lobby-1', 'user-a', 'Alice', undefined
      );
    });

    it('broadcastPeerLeft delegates to SyncService', () => {
      sse.broadcastPeerLeft('lobby-1', 'user-a');
      expect(mockSync.broadcastPeerLeft).toHaveBeenCalledWith('lobby-1', 'user-a', undefined);
    });

    it('broadcastPeerProducer delegates to SyncService with excludeUserId', () => {
      sse.broadcastPeerProducer('lobby-1', 'prod-1', 'audio', 'user-a', 'user-a');
      expect(mockSync.broadcastPeerProducer).toHaveBeenCalledWith(
        'lobby-1', 'prod-1', 'audio', 'user-a', 'user-a'
      );
    });

    it('broadcastPeerProducerClosed delegates to SyncService', () => {
      sse.broadcastPeerProducerClosed('lobby-1', 'prod-1', 'user-a');
      expect(mockSync.broadcastPeerProducerClosed).toHaveBeenCalledWith(
        'lobby-1', 'prod-1', 'user-a'
      );
    });

    it('broadcastUtterance delegates to SyncService', () => {
      const utterance = {
        text: 'hello',
        isFinal: true,
        confidence: 0.99,
        participantId: 'user-a',
        speaker: 'user-a',
        timestamp: '2024-01-01T00:00:00Z',
        tier: 'cloud-provider' as const,
        mode: 'per-mic' as const,
      };
      sse.broadcastUtterance('lobby-1', utterance);
      expect(mockSync.broadcastUtterance).toHaveBeenCalledWith('lobby-1', utterance);
    });
  });

  describe('replayHistory', () => {
    it('delegates to SyncService.replayHistory', () => {
      const res = createMockResponse();
      const history = [{ userId: 'user-a', content: 'hello', timestamp: '2024-01-01' }];
      sse.replayHistory(res, history);
      expect(mockSync.replayHistory).toHaveBeenCalledWith(res, history);
    });
  });
});
