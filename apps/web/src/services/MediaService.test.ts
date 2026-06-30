// @low-signal: mocks WebRTC boundary (MediaStreamTrack, MediaStream, navigator.mediaDevices)
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MediaService, type RemoteParticipantState } from './MediaService';
import type { TranscriptionEvent, ParticipantView } from '@caroline/shared';

function mockSyncService() {
  return {
    onEvent: vi.fn().mockReturnValue(vi.fn()),
  };
}

/**
 * Creates a sync service mock that captures event handlers so tests can
 * simulate incoming SSE events (utterance, history, etc.).
 */
function createEventCapturingSyncService() {
  const handlers: Record<string, (data: unknown) => void> = {};
  const unsubs: Array<() => void> = [];
  return {
    onEvent: vi.fn((eventName: string, handler: (data: unknown) => void) => {
      handlers[eventName] = handler;
      const unsub = () => { delete handlers[eventName]; };
      unsubs.push(unsub);
      return unsub;
    }),
    _handlers: handlers,
    _unsubs: unsubs,
  };
}

function createMockProducer() {
  return {
    close: vi.fn(),
    track: { stop: vi.fn() },
  };
}

function createMockTrack(): MediaStreamTrack {
  const track = { stop: vi.fn() } as unknown as MediaStreamTrack;
  return track;
}

function createMockStream(tracks?: MediaStreamTrack[]): MediaStream {
  return {
    getTracks: () => tracks ?? [],
  } as unknown as MediaStream;
}

describe('MediaService video methods', () => {
  let service: MediaService;

  beforeEach(() => {
    service = new MediaService('test-lobby', mockSyncService());
  });

  describe('isVideoActive', () => {
    it('returns false by default', () => {
      expect(service.isVideoActive).toBe(false);
    });
  });

  describe('stopVideo', () => {
    it('does nothing when no video is active', () => {
      expect(() => service.stopVideo()).not.toThrow();
      expect(service.isVideoActive).toBe(false);
    });

    it('closes producer, stops track, stops stream, fires callback', () => {
      const producerMock = createMockProducer() as unknown as {
        close: ReturnType<typeof vi.fn>;
        track: { stop: ReturnType<typeof vi.fn> };
      };
      const trackMock = createMockTrack();
      const streamMock = createMockStream([trackMock]);

      (service as unknown as Record<string, unknown>).videoProducer = producerMock;
      (service as unknown as Record<string, unknown>).videoTrack = trackMock;
      (service as unknown as Record<string, unknown>).videoStream = streamMock;

      const callback = vi.fn();
      service.onVideoStream(callback);

      service.stopVideo();

      expect(producerMock.close).toHaveBeenCalled();
      expect(trackMock.stop).toHaveBeenCalled();
      expect(callback).toHaveBeenCalledWith(null);
      expect(service.isVideoActive).toBe(false);
    });

    it('is idempotent — calling twice does not throw', () => {
      expect(() => {
        service.stopVideo();
        service.stopVideo();
      }).not.toThrow();
    });
  });

  describe('startVideo', () => {
    it('calls captureVideo which invokes getUserMedia', async () => {
      const mockStream = createMockStream([createMockTrack()]);
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(mockStream);

      const callback = vi.fn();
      service.onVideoStream(callback);

      await service.startVideo();

      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(
        expect.objectContaining({ video: expect.any(Object) }),
      );

      navigator.mediaDevices.getUserMedia = originalGetUserMedia;
    });

    it('survives getUserMedia rejection gracefully', async () => {
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = vi.fn().mockRejectedValue(new Error('NotAllowedError'));

      await expect(service.startVideo()).resolves.toBeUndefined();
      expect(consoleWarn).toHaveBeenCalled();
      const warnArg = consoleWarn.mock.calls[0]?.[0];
      expect(warnArg).toContain('Video capture failed');
      expect(warnArg).toContain('NotAllowedError');

      navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      consoleWarn.mockRestore();
    });
  });
});

// ── Task 2.3: SSE utterance dedup tests ───────────────────────────────

describe('SSE utterance dedup (Task 2.3)', () => {
  let service: MediaService;
  let syncMock: ReturnType<typeof createEventCapturingSyncService>;

  beforeEach(() => {
    syncMock = createEventCapturingSyncService();
    service = new MediaService('test-lobby', syncMock as unknown as { onEvent: (eventName: string, handler: (data: unknown) => void) => () => void });
  });

  function sendUtterance(data: {
    text: string;
    isFinal?: boolean;
    confidence?: number;
    participantId?: string;
    speaker?: string;
    timestamp?: string;
    utteranceId?: string;
  }) {
    const handler = syncMock._handlers['utterance'];
    if (!handler) throw new Error('utterance handler not registered');
    handler(data);
  }

  it('first utterance passes through to callback', () => {
    const callback = vi.fn();
    service.onTranscript(callback);

    sendUtterance({
      text: 'hello world',
      isFinal: true,
      confidence: 0.99,
      participantId: 'user-a',
      speaker: 'user-a',
      timestamp: new Date().toISOString(),
      utteranceId: 'utt-1',
    });

    expect(callback).toHaveBeenCalledTimes(1);
    const event: TranscriptionEvent = callback.mock.calls[0]![0]!;
    expect(event.text).toBe('hello world');
    expect(event.participantId).toBe('user-a');
    expect(event.utteranceId).toBe('utt-1');
    expect(event.tier).toBe('cloud-provider');
  });

  it('duplicate utterance (same utteranceId) is filtered', () => {
    const callback = vi.fn();
    service.onTranscript(callback);

    const utterance = {
      text: 'hello world',
      isFinal: true,
      confidence: 0.99,
      participantId: 'user-a',
      speaker: 'user-a',
      timestamp: new Date().toISOString(),
      utteranceId: 'utt-1',
    };

    sendUtterance(utterance);
    sendUtterance(utterance); // duplicate — should be filtered

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('different-participantId utterance passes through', () => {
    const callback = vi.fn();
    service.onTranscript(callback);

    sendUtterance({
      text: 'hello from A',
      isFinal: true,
      confidence: 0.99,
      participantId: 'user-a',
      speaker: 'user-a',
      timestamp: new Date().toISOString(),
      utteranceId: 'utt-1',
    });

    sendUtterance({
      text: 'hello from B',
      isFinal: true,
      confidence: 0.99,
      participantId: 'user-b',
      speaker: 'user-b',
      timestamp: new Date().toISOString(),
      utteranceId: 'utt-2',
    });

    expect(callback).toHaveBeenCalledTimes(2);
    const first: TranscriptionEvent = callback.mock.calls[0]![0]!;
    const second: TranscriptionEvent = callback.mock.calls[1]![0]!;
    expect(first.participantId).toBe('user-a');
    expect(second.participantId).toBe('user-b');
  });

  it('seenTranscripts cleared on stop()', () => {
    const callback = vi.fn();
    service.onTranscript(callback);

    sendUtterance({
      text: 'first',
      isFinal: true,
      confidence: 0.99,
      participantId: 'user-a',
      timestamp: new Date().toISOString(),
      utteranceId: 'utt-1',
    });

    expect(callback).toHaveBeenCalledTimes(1);

    // Verify seenTranscripts is populated
    const seenBefore = (service as unknown as { seenTranscripts: Set<string> }).seenTranscripts;
    expect(seenBefore.size).toBeGreaterThan(0);

    service.stop();

    // After stop, seenTranscripts should be cleared (fresh Set)
    const seenAfter = (service as unknown as { seenTranscripts: Set<string> }).seenTranscripts;
    expect(seenAfter.size).toBe(0);
  });
});

// ── Sprint 6: emitParticipants / ParticipantView[] dedup tests ─────────

describe('emitParticipants — ParticipantView[] emission (Sprint 6)', () => {
  let service: MediaService;
  let syncMock: ReturnType<typeof createEventCapturingSyncService>;
  let capturedParticipants: ParticipantView[][] = [];

  beforeEach(() => {
    syncMock = createEventCapturingSyncService();
    service = new MediaService('test-lobby', syncMock as unknown as { onEvent: (eventName: string, handler: (data: unknown) => void) => () => void });
    capturedParticipants = [];
    service.setUserId('local-user-1');
    service.onParticipantsChanged((pvs) => {
      capturedParticipants.push([...pvs]);
    });
  });

  it('emits local participant on connect (before any remote peers)', () => {
    // Simulate peer-joined with a remote user to trigger emit
    const handler = syncMock._handlers['peer-joined'];
    if (handler) handler({ userId: 'user-b', displayName: 'User B' });

    const last = capturedParticipants[capturedParticipants.length - 1];
    expect(last).toBeDefined();
    const local = last!.find(p => p.isLocal);
    expect(local).toBeDefined();
    expect(local!.userId).toBe('local-user-1');
  });

  it('includes remote participants after peer-joined', () => {
    const handler = syncMock._handlers['peer-joined'];
    if (handler) handler({ userId: 'user-b', displayName: 'User B' });

    const last = capturedParticipants[capturedParticipants.length - 1];
    expect(last).toBeDefined();
    const remote = last!.find(p => p.userId === 'user-b');
    expect(remote).toBeDefined();
    expect(remote!.isLocal).toBe(false);
    expect(remote!.displayName).toBe('User B');
  });

  it('never contains duplicate userId entries', () => {
    const handler = syncMock._handlers['peer-joined'];
    if (handler) {
      handler({ userId: 'user-b', displayName: 'User B' });
      handler({ userId: 'user-c', displayName: 'User C' });
    }

    const last = capturedParticipants[capturedParticipants.length - 1];
    expect(last).toBeDefined();
    const ids = last!.map(p => p.userId);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it('never contains local user as a remote entry (self-guard)', () => {
    // First add a valid remote to trigger emitParticipants with local state present
    const joinHandler = syncMock._handlers['peer-joined'];
    if (joinHandler) {
      joinHandler({ userId: 'user-b', displayName: 'User B' });
    }

    // Verify local + user-b are present
    let last = capturedParticipants[capturedParticipants.length - 1];
    expect(last).toBeDefined();
    expect(last!.filter(p => p.userId === 'local-user-1').length).toBe(1);
    expect(last!.find(p => p.userId === 'local-user-1')!.isLocal).toBe(true);

    // Attempt a self-leak via peer-joined (should be silently filtered)
    // The self-guard returns early, so emitParticipants is NOT called again.
    // capturedParticipants should still only have the pre-leak entry.
    const preCount = capturedParticipants.length;
    if (joinHandler) {
      joinHandler({ userId: 'local-user-1', displayName: 'Self Leak' });
    }
    expect(capturedParticipants.length).toBe(preCount); // no new emission

    // Verify the last emission still has local only once
    last = capturedParticipants[capturedParticipants.length - 1];
    const selfEntries = last!.filter(p => p.userId === 'local-user-1');
    expect(selfEntries.length).toBe(1);
    expect(selfEntries[0]!.isLocal).toBe(true);

    // Also verify user-b is still present
    expect(last!.find(p => p.userId === 'user-b')).toBeDefined();
  });

  it('updates isAudioMuted when toggleMute is called', () => {
    const handler = syncMock._handlers['peer-joined'];
    if (handler) handler({ userId: 'user-b', displayName: 'User B' });

    // We need to mock audioTrack for toggleMute to work
    (service as unknown as Record<string, unknown>).audioTrack = {
      readyState: 'live',
      enabled: true,
      stop: vi.fn(),
    } as unknown as MediaStreamTrack;

    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    service.toggleMute();

    const last = capturedParticipants[capturedParticipants.length - 1];
    const local = last!.find(p => p.isLocal);
    expect(local).toBeDefined();
    expect(local!.isAudioMuted).toBe(true);
  });

  it('updates hasVideo when stopVideo is called', () => {
    const handler = syncMock._handlers['peer-joined'];
    if (handler) handler({ userId: 'user-b', displayName: 'User B' });

    // Set up mock video state
    (service as unknown as Record<string, unknown>).videoTrack = {
      readyState: 'live',
      enabled: true,
      stop: vi.fn(),
    } as unknown as MediaStreamTrack;
    (service as unknown as Record<string, unknown>).videoStream = createMockStream([]);

    service.stopVideo();

    const last = capturedParticipants[capturedParticipants.length - 1];
    const local = last!.find(p => p.isLocal);
    expect(local).toBeDefined();
    expect(local!.hasVideo).toBe(false);
  });

  it('removes remote participant on peer-left', () => {
    const joinHandler = syncMock._handlers['peer-joined'];
    if (joinHandler) joinHandler({ userId: 'user-b', displayName: 'User B' });

    const before = capturedParticipants[capturedParticipants.length - 1];
    expect(before!.find(p => p.userId === 'user-b')).toBeDefined();

    const leaveHandler = syncMock._handlers['peer-left'];
    if (leaveHandler) leaveHandler({ userId: 'user-b' });

    const after = capturedParticipants[capturedParticipants.length - 1];
    expect(after!.find(p => p.userId === 'user-b')).toBeUndefined();
  });
});

// ── V1: videoStream clobber-resistance tests ──────────────────────────

describe('emitParticipants — videoStream preservation (V1)', () => {
  let service: MediaService;
  let syncMock: ReturnType<typeof createEventCapturingSyncService>;
  let capturedParticipants: ParticipantView[][] = [];

  beforeEach(() => {
    syncMock = createEventCapturingSyncService();
    service = new MediaService('test-lobby', syncMock as unknown as { onEvent: (eventName: string, handler: (data: unknown) => void) => () => void });
    capturedParticipants = [];
    service.setUserId('local-user-1');
    service.onParticipantsChanged((pvs) => {
      capturedParticipants.push(pvs);
    });
  });

  function setRemoteVideo(userId: string, stream: MediaStream) {
    const mapAccess = service as unknown as { remoteParticipantMap: Map<string, RemoteParticipantState> };
    mapAccess.remoteParticipantMap.set(userId, {
      userId,
      hasAudio: true,
      hasVideo: true,
      videoStream: stream,
    });
    (service as unknown as { knownProducerIds: Set<string> }).knownProducerIds.add('prod-' + userId);
  }

  // T1: clobber-resistance lock-in — emitParticipants preserves videoStream from remoteParticipantMap
  it('includes remote videoStream in ParticipantView when set on remoteParticipantMap (T1 — clobber-resistance lock-in)', () => {
    const mockStream = createMockStream([createMockTrack()]);
    setRemoteVideo('user-a', mockStream);

    // Simulate _doStart trailing emit (or any other emit site)
    (service as unknown as { emitParticipants(): void }).emitParticipants();

    const last = capturedParticipants[capturedParticipants.length - 1];
    expect(last).toBeDefined();
    const remote = last!.find(p => p.userId === 'user-a');
    expect(remote).toBeDefined();
    expect(remote!.videoStream).toBe(mockStream);
    expect(remote!.hasVideo).toBe(true);
  });

  // T2: late-joiner invariant — first joiner's video survives setup
  it('preserves first-joiner video for late-joiner after setup (T2 — late-joiner asymmetry)', () => {
    const mockStream = createMockStream([createMockTrack()]);

    // Simulate state after _doStart consumed A's producers:
    // A's audio and video are in the map (hasAudio + hasVideo both true, videoStream set by consumeRemoteProducer)
    setRemoteVideo('user-a', mockStream);

    // Simulate peer-joined for user-b — this also calls emitParticipants
    const joinHandler = syncMock._handlers['peer-joined'];
    if (joinHandler) joinHandler({ userId: 'user-b', displayName: 'User B' });

    // After peer-joined, emit must still have A's videoStream
    const last = capturedParticipants[capturedParticipants.length - 1];
    expect(last).toBeDefined();
    const remoteA = last!.find(p => p.userId === 'user-a');
    expect(remoteA).toBeDefined();
    expect(remoteA!.videoStream).toBe(mockStream);
  });

  // T3: mute-toggle re-clobber regression — remote videoStream survives any subsequent emitParticipants call
  it('preserves remote videoStream after mute toggle (T3 — re-clobber regression)', () => {
    const mockStream = createMockStream([createMockTrack()]);
    setRemoteVideo('user-a', mockStream);

    // Inject audioTrack so toggleMute works without throwing
    (service as unknown as Record<string, unknown>).audioTrack = {
      readyState: 'live',
      enabled: true,
      stop: vi.fn(),
    } as unknown as MediaStreamTrack;

    // toggleMute calls emitParticipants internally
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    service.toggleMute();

    const afterMute = capturedParticipants[capturedParticipants.length - 1];
    expect(afterMute).toBeDefined();
    const remoteAfterMute = afterMute!.find(p => p.userId === 'user-a');
    expect(remoteAfterMute).toBeDefined();
    expect(remoteAfterMute!.videoStream).toBe(mockStream);

    // Toggle back — videoStream must still be present
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    service.toggleMute();
    const afterUnmute = capturedParticipants[capturedParticipants.length - 1];
    const remoteAfterUnmute = afterUnmute!.find(p => p.userId === 'user-a');
    expect(remoteAfterUnmute!.videoStream).toBe(mockStream);
  });
});
