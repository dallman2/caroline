import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PresenceService } from './presence.service';
import type { SseService } from './sse.service';

describe('PresenceService', () => {
  let presence: PresenceService;
  let mockSse: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    mockSse = {
      broadcastPeerJoined: vi.fn(),
      broadcastPeerLeft: vi.fn(),
      broadcastPeerProducer: vi.fn(),
      broadcastPeerProducerClosed: vi.fn(),
      broadcast: vi.fn(),
      broadcastUtterance: vi.fn(),
      addClient: vi.fn(),
      replayHistory: vi.fn(),
    };
    presence = new PresenceService(mockSse as unknown as SseService);
  });

  describe('registerTransport', () => {
    it('broadcasts peer-joined on first transport for a user in a lobby', () => {
      presence.registerTransport('lobby-1', 'user-a', 'transport-1');

      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledTimes(1);
      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledWith('lobby-1', 'user-a', undefined);
    });

    it('does NOT broadcast peer-joined on second transport for same user', () => {
      presence.registerTransport('lobby-1', 'user-a', 'transport-1');
      presence.registerTransport('lobby-1', 'user-a', 'transport-2');

      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledTimes(1);
    });

    it('broadcasts peer-joined for different users in same lobby', () => {
      presence.registerTransport('lobby-1', 'user-a', 'transport-1');
      presence.registerTransport('lobby-1', 'user-b', 'transport-2');

      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledTimes(2);
      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledWith('lobby-1', 'user-a', undefined);
      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledWith('lobby-1', 'user-b', undefined);
    });

    it('broadcasts peer-joined for same user in different lobbies', () => {
      presence.registerTransport('lobby-1', 'user-a', 'transport-1');
      presence.registerTransport('lobby-2', 'user-a', 'transport-2');

      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledTimes(2);
      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledWith('lobby-1', 'user-a', undefined);
      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledWith('lobby-2', 'user-a', undefined);
    });
  });

  describe('removeTransport', () => {
    it('does NOT broadcast peer-left when user still has other transports', () => {
      presence.registerTransport('lobby-1', 'user-a', 'transport-1');
      presence.registerTransport('lobby-1', 'user-a', 'transport-2');

      presence.removeTransport('transport-1');

      expect(mockSse.broadcastPeerLeft).not.toHaveBeenCalled();
    });

    it('broadcasts peer-left when last transport is removed', () => {
      presence.registerTransport('lobby-1', 'user-a', 'transport-1');
      presence.registerTransport('lobby-1', 'user-a', 'transport-2');

      presence.removeTransport('transport-1');
      presence.removeTransport('transport-2');

      expect(mockSse.broadcastPeerLeft).toHaveBeenCalledTimes(1);
      expect(mockSse.broadcastPeerLeft).toHaveBeenCalledWith('lobby-1', 'user-a');
    });

    it('does nothing for unknown transportId', () => {
      presence.removeTransport('nonexistent');

      expect(mockSse.broadcastPeerLeft).not.toHaveBeenCalled();
    });
  });

  describe('registerProducer', () => {
    it('broadcasts peer-producer with excludeUserId set to originator', () => {
      presence.registerProducer('prod-1', 'user-a', 'lobby-1', 'audio');

      expect(mockSse.broadcastPeerProducer).toHaveBeenCalledTimes(1);
      expect(mockSse.broadcastPeerProducer).toHaveBeenCalledWith(
        'lobby-1',
        'prod-1',
        'audio',
        'user-a',
        'user-a' // excludeUserId = originator
      );
    });

    it('handles video kind correctly', () => {
      presence.registerProducer('prod-2', 'user-b', 'lobby-2', 'video');

      expect(mockSse.broadcastPeerProducer).toHaveBeenCalledWith(
        'lobby-2',
        'prod-2',
        'video',
        'user-b',
        'user-b'
      );
    });
  });

  describe('unregisterProducer', () => {
    it('broadcasts peer-producer-closed for known producer', () => {
      presence.registerProducer('prod-1', 'user-a', 'lobby-1', 'audio');
      presence.unregisterProducer('prod-1');

      expect(mockSse.broadcastPeerProducerClosed).toHaveBeenCalledTimes(1);
      expect(mockSse.broadcastPeerProducerClosed).toHaveBeenCalledWith(
        'lobby-1',
        'prod-1',
        'user-a'
      );
    });

    it('does nothing for unknown producerId', () => {
      presence.unregisterProducer('nonexistent');

      expect(mockSse.broadcastPeerProducerClosed).not.toHaveBeenCalled();
    });
  });

  describe('getParticipantCount', () => {
    it('returns 0 for empty lobby', () => {
      expect(presence.getParticipantCount('lobby-1')).toBe(0);
    });

    it('returns correct count for lobby with participants', () => {
      presence.registerTransport('lobby-1', 'user-a', 't1');
      presence.registerTransport('lobby-1', 'user-b', 't2');

      expect(presence.getParticipantCount('lobby-1')).toBe(2);
    });

    it('tracks lobbies independently', () => {
      presence.registerTransport('lobby-1', 'user-a', 't1');
      presence.registerTransport('lobby-2', 'user-b', 't2');
      presence.registerTransport('lobby-2', 'user-c', 't3');

      expect(presence.getParticipantCount('lobby-1')).toBe(1);
      expect(presence.getParticipantCount('lobby-2')).toBe(2);
    });
  });

  describe('getParticipants', () => {
    it('returns empty array for unknown lobby', () => {
      expect(presence.getParticipants('lobby-1')).toEqual([]);
    });

    it('returns userIds in the lobby', () => {
      presence.registerTransport('lobby-1', 'user-a', 't1');
      presence.registerTransport('lobby-1', 'user-b', 't2');

      const participants = presence.getParticipants('lobby-1');
      expect(participants).toHaveLength(2);
      expect(participants).toContain('user-a');
      expect(participants).toContain('user-b');
    });

    it('returns empty array after all participants removed', () => {
      presence.registerTransport('lobby-1', 'user-a', 't1');
      presence.removeTransport('t1');

      expect(presence.getParticipants('lobby-1')).toEqual([]);
    });
  });

  describe('stress: rapid join/leave cycles', () => {
    it('handles rapid join/leave cycles without state drift', () => {
      for (let i = 1; i <= 5; i++) {
        presence.registerTransport('lobby-1', 'user-a', `t-${i}`);
        presence.removeTransport(`t-${i}`);
      }

      expect(presence.getParticipantCount('lobby-1')).toBe(0);
      // peer-joined should fire exactly 5 times (once per first transport)
      // peer-left should fire exactly 5 times (once per last transport removed)
      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledTimes(5);
      expect(mockSse.broadcastPeerLeft).toHaveBeenCalledTimes(5);
    });

    it('handles overlapping multi-transport join/leave correctly', () => {
      // User creates 3 transports, then closes them one by one
      presence.registerTransport('lobby-1', 'user-a', 't1');
      presence.registerTransport('lobby-1', 'user-a', 't2');
      presence.registerTransport('lobby-1', 'user-a', 't3');

      expect(presence.getParticipantCount('lobby-1')).toBe(1);
      expect(mockSse.broadcastPeerJoined).toHaveBeenCalledTimes(1);

      presence.removeTransport('t1');
      expect(presence.getParticipantCount('lobby-1')).toBe(1);
      expect(mockSse.broadcastPeerLeft).not.toHaveBeenCalled();

      presence.removeTransport('t2');
      expect(presence.getParticipantCount('lobby-1')).toBe(1);
      expect(mockSse.broadcastPeerLeft).not.toHaveBeenCalled();

      presence.removeTransport('t3');
      expect(presence.getParticipantCount('lobby-1')).toBe(0);
      expect(mockSse.broadcastPeerLeft).toHaveBeenCalledTimes(1);
    });
  });
});
