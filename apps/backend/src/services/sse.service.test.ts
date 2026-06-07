import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SseService } from './sse.service';
import type { Response } from 'express';

function createMockResponse(): Response {
  const res = {
    write: vi.fn(),
    on: vi.fn(),
    end: vi.fn(),
  } as unknown as Response;
  return res;
}

describe('SseService', () => {
  let sse: SseService;

  beforeEach(() => {
    sse = new SseService();
  });

  describe('addClient', () => {
    it('adds a client with userId', () => {
      const res = createMockResponse();
      sse.addClient('lobby-1', res, 'user-a');

      // Broadcast should reach the client
      sse.broadcast('lobby-1', 'test', { msg: 'hello' });
      expect(res.write).toHaveBeenCalledWith(expect.stringContaining('event: test'));
    });

    it('defaults userId to unknown when not provided', () => {
      const res = createMockResponse();
      sse.addClient('lobby-1', res);

      // Should not throw — defaults to 'unknown'
      sse.broadcast('lobby-1', 'test', {});
      expect(res.write).toHaveBeenCalled();
    });

    it('removes client on response close', () => {
      const res = createMockResponse();
      sse.addClient('lobby-1', res, 'user-a');

      // Capture the close handler
      const closeHandler = (res.on as any).mock.calls.find((c: unknown[]) => c[0] === 'close');
      expect(closeHandler).toBeDefined();
      closeHandler[1](); // trigger close

      // Broadcast should no longer reach this client
      sse.broadcast('lobby-1', 'test', {});
      expect(res.write).toHaveBeenCalledTimes(0); // Only initial setup, no broadcast
    });
  });

  describe('broadcast', () => {
    it('writes SSE-formatted payload to all clients', () => {
      const res1 = createMockResponse();
      const res2 = createMockResponse();
      sse.addClient('lobby-1', res1, 'user-a');
      sse.addClient('lobby-1', res2, 'user-b');

      sse.broadcast('lobby-1', 'utterance', { text: 'hello' });

      expect(res1.write).toHaveBeenCalledWith(
        expect.stringContaining('event: utterance')
      );
      expect(res2.write).toHaveBeenCalledWith(
        expect.stringContaining('event: utterance')
      );
    });

    it('does not send to clients in other lobbies', () => {
      const res1 = createMockResponse();
      const res2 = createMockResponse();
      sse.addClient('lobby-1', res1, 'user-a');
      sse.addClient('lobby-2', res2, 'user-b');

      sse.broadcast('lobby-1', 'test', {});

      expect(res1.write).toHaveBeenCalled();
      expect(res2.write).not.toHaveBeenCalled();
    });

    it('excludes specified userId when excludeUserId is provided', () => {
      const res1 = createMockResponse();
      const res2 = createMockResponse();
      sse.addClient('lobby-1', res1, 'user-a');
      sse.addClient('lobby-1', res2, 'user-b');

      sse.broadcast('lobby-1', 'test', {}, 'user-a');

      expect(res1.write).not.toHaveBeenCalled();
      expect(res2.write).toHaveBeenCalled();
    });

    it('does nothing for lobby with no clients', () => {
      // Should not throw
      sse.broadcast('empty-lobby', 'test', {});
    });
  });

  describe('convenience methods', () => {
    it('broadcastPeerJoined calls broadcast with correct event', () => {
      const res = createMockResponse();
      sse.addClient('lobby-1', res, 'user-b');

      sse.broadcastPeerJoined('lobby-1', 'user-a');

      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('event: peer-joined')
      );
      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('"userId":"user-a"')
      );
    });

    it('broadcastPeerLeft calls broadcast with correct event', () => {
      const res = createMockResponse();
      sse.addClient('lobby-1', res, 'user-b');

      sse.broadcastPeerLeft('lobby-1', 'user-a');

      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('event: peer-left')
      );
    });

    it('broadcastPeerProducer calls broadcast with excludeUserId', () => {
      const res1 = createMockResponse();
      const res2 = createMockResponse();
      sse.addClient('lobby-1', res1, 'user-a');
      sse.addClient('lobby-1', res2, 'user-b');

      sse.broadcastPeerProducer('lobby-1', 'prod-1', 'audio', 'user-a', 'user-a');

      // user-a should be excluded
      expect(res1.write).not.toHaveBeenCalled();
      expect(res2.write).toHaveBeenCalledWith(
        expect.stringContaining('event: peer-producer')
      );
      expect(res2.write).toHaveBeenCalledWith(
        expect.stringContaining('"producerId":"prod-1"')
      );
    });

    it('broadcastPeerProducerClosed calls broadcast without excludeUserId', () => {
      const res = createMockResponse();
      sse.addClient('lobby-1', res, 'user-b');

      sse.broadcastPeerProducerClosed('lobby-1', 'prod-1', 'user-a');

      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('event: peer-producer-closed')
      );
    });

    it('broadcastUtterance broadcasts to all clients', () => {
      const res = createMockResponse();
      sse.addClient('lobby-1', res, 'user-a');

      sse.broadcastUtterance('lobby-1', {
        text: 'hello',
        isFinal: true,
        confidence: 0.99,
        participantId: 'user-a',
        speaker: 'user-a',
        timestamp: '2024-01-01T00:00:00Z',
        tier: 'cloud-provider',
        mode: 'per-mic',
      });

      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('event: utterance')
      );
    });
  });

  describe('replayHistory', () => {
    it('writes history SSE event to a specific response', () => {
      const res = createMockResponse();
      const history = [{ userId: 'user-a', content: 'hello', timestamp: '2024-01-01' }];

      sse.replayHistory(res, history);

      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('event: history')
      );
    });
  });
});
