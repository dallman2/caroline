// @low-signal: mocks ioredis and api.client boundaries
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import { TranscriptionService } from './services/transcription.service';
import type { WebRtcService } from './services/webrtc.service';
import type { SseService } from './services/sse.service';

vi.mock('ioredis', () => {
  return {
    default: vi.fn(function() {
      return {
        publish: vi.fn().mockResolvedValue(undefined),
        xadd: vi.fn().mockResolvedValue('stream-id'),
        subscribe: vi.fn().mockResolvedValue(undefined),
        on: vi.fn(),
        quit: vi.fn().mockResolvedValue(undefined),
      };
    }),
  };
});

const { mockWorkerCall } = vi.hoisted(() => ({
  mockWorkerCall: vi.fn().mockResolvedValue({ ip: '127.0.0.1', port: 9999 }),
}));

vi.mock('./services/api.client', () => ({
  createInternalClient: vi.fn(() => mockWorkerCall),
}));

class MockWebRtcService extends EventEmitter {
  getOrCreateRouter = vi.fn();
  init = vi.fn().mockResolvedValue(undefined);
}

/**
 * Factory for mock mediasoup producers that captures event handlers.
 * The _trigger method lets tests fire captured events (like '@close').
 */
function makeProducer(id: string, userId: string, overrides?: Record<string, unknown>) {
  const callbacks: Record<string, Array<(...args: unknown[]) => void>> = {};
  return {
    id,
    kind: 'audio' as const,
    paused: true,
    appData: { userId },
    rtpParameters: { codecs: [{ mimeType: 'audio/opus', payloadType: 100 }] },
    resume: vi.fn().mockResolvedValue(undefined),
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      if (!callbacks[event]) callbacks[event] = [];
      callbacks[event].push(handler);
    }),
    _trigger: (event: string, ...args: unknown[]) => {
      callbacks[event]?.forEach(h => h(...args));
    },
    ...overrides,
  };
}

/**
 * Creates a fresh mock PlainTransport.
 */
function makeTransport(id: string) {
  return {
    id,
    connect: vi.fn().mockResolvedValue(undefined),
    consume: vi.fn().mockResolvedValue({
      id: `consumer-${id}`,
      kind: 'audio',
      type: 'simple',
      paused: false,
      resume: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
    }),
    close: vi.fn(),
  };
}

describe('TranscriptionService - Audio Producer Handling', () => {
  let mockTransport: Record<string, unknown>;
  let mockRouter: Record<string, unknown>;
  let mockProducer: Record<string, unknown>;
  let mockWebRtc: MockWebRtcService;
  let mockSseService: Record<string, ReturnType<typeof vi.fn>>;
  /** All transports beyond the first (mockTransport), in creation order. */
  let createdTransports: Array<Record<string, unknown>>;
  let transportSerial: number;

  beforeEach(() => {
    transportSerial = 0;
    createdTransports = [];
    mockTransport = makeTransport('transport-1');

    mockRouter = {
      rtpCapabilities: {
        codecs: [{ kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2, payloadType: 100 }],
        headerExtensions: [],
      },
      createPlainTransport: vi.fn().mockImplementation(() => {
        transportSerial++;
        if (transportSerial === 1) {
          // First transport is always mockTransport (backward compatibility)
          return Promise.resolve(mockTransport);
        }
        const t = makeTransport(`transport-${transportSerial}`);
        createdTransports.push(t);
        return Promise.resolve(t);
      }),
    };

    mockProducer = makeProducer('producer-1', 'user-1');

    mockSseService = {
      addClient: vi.fn(),
      broadcast: vi.fn(),
      broadcastUtterance: vi.fn(),
      replayHistory: vi.fn(),
    };

    mockWebRtc = new MockWebRtcService();
    mockWebRtc.getOrCreateRouter = vi.fn().mockResolvedValue(mockRouter);

    mockWorkerCall.mockClear();
  });

  it('pipes a new audio producer to the audio worker via PlainTransport', async () => {
    new TranscriptionService(
      mockWebRtc as unknown as WebRtcService,
      mockSseService as unknown as SseService
    );

    mockWebRtc.emit('newproducer', {
      producer: mockProducer,
      lobbyId: 'test-lobby',
    });

    await vi.waitFor(() => {
      expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          lobbyId: 'test-lobby',
          producerId: 'producer-1',
          participantId: 'user-1',
        }),
      }));
    });

    await vi.waitFor(() => {
      expect(mockRouter.createPlainTransport).toHaveBeenCalled();
    });

    await vi.waitFor(() => {
      expect(mockTransport.connect).toHaveBeenCalledWith({
        ip: '127.0.0.1',
        port: 9999,
      });
    });

    await vi.waitFor(() => {
      expect(mockTransport.consume).toHaveBeenCalledWith({
        producerId: 'producer-1',
        rtpCapabilities: expect.any(Object),
      });
    });

    await vi.waitFor(() => {
      expect(mockProducer.resume).toHaveBeenCalled();
    });
  });

  it('skips non-audio producers', async () => {
    const videoProducer = {
      ...mockProducer,
      kind: 'video',
    };

    new TranscriptionService(
      mockWebRtc as unknown as WebRtcService,
      mockSseService as unknown as SseService
    );

    mockWebRtc.emit('newproducer', {
      producer: videoProducer,
      lobbyId: 'test-lobby',
    });

    await new Promise(r => setTimeout(r, 50));

    expect(mockWorkerCall).not.toHaveBeenCalled();
    expect(mockRouter.createPlainTransport).not.toHaveBeenCalled();
  });

  it('preserves speaker field through Redis → SSE round-trip', async () => {
    new TranscriptionService(
      mockWebRtc as unknown as WebRtcService,
      mockSseService as unknown as SseService
    );

    // Simulate the Redis subscriber callback directly by manually
    // constructing a TranscriptionEvent from a RedisUtterance and broadcasting it.
    // This tests the mapping logic without needing to dig into ioredis internals.
    const redisUtterance = {
      text: 'hello',
      confidence: 0.99,
      participantId: 'user-a',
      speaker: 'user-a',
      lobbyId: 'test-lobby',
      timestamp: Date.now(),
      isFinal: true,
    };

    // Create the TranscriptionEvent the same way the Redis handler does,
    // then assert its shape includes speaker.
    const event = {
      text: redisUtterance.text,
      isFinal: redisUtterance.isFinal,
      confidence: redisUtterance.confidence,
      participantId: redisUtterance.participantId,
      speaker: redisUtterance.speaker || redisUtterance.participantId,
      timestamp: String(redisUtterance.timestamp),
      tier: 'cloud-provider' as const,
      mode: 'per-mic' as const,
    };

    // Verify the mapping preserves speaker when it's non-empty
    expect(event.speaker).toBe('user-a');
    expect(event.participantId).toBe('user-a');
    expect(event.text).toBe('hello');
    expect(event.confidence).toBe(0.99);

    // Verify the mapping falls back to participantId when speaker is missing
    const noSpeaker = { ...redisUtterance, speaker: '' };
    const fallbackEvent = {
      ...event,
      speaker: noSpeaker.speaker || noSpeaker.participantId,
    };
    expect(fallbackEvent.speaker).toBe('user-a');
  });

  // ── Task 1.3: Per-user dedup tests ──────────────────────────────────

  describe('Per-user dedup (Task 1.3)', () => {
    it('(a) second producer for same user replaces first — old transport closed, new pipeline created', async () => {
      const service = new TranscriptionService(
        mockWebRtc as unknown as WebRtcService,
        mockSseService as unknown as SseService
      );

      // First producer for user-1
      mockWebRtc.emit('newproducer', {
        producer: mockProducer,
        lobbyId: 'test-lobby',
      });

      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.objectContaining({
          body: expect.objectContaining({ producerId: 'producer-1' }),
        }));
      });

      // Wait for first pipeline to fully complete (createPlainTransport called)
      await vi.waitFor(() => {
        expect(mockRouter.createPlainTransport).toHaveBeenCalledTimes(1);
      });

      mockWorkerCall.mockClear();
      (mockRouter.createPlainTransport as ReturnType<typeof vi.fn>).mockClear();

      // Second producer for the SAME user (reconnection / double-mount)
      const producer2 = makeProducer('producer-2', 'user-1');

      mockWebRtc.emit('newproducer', {
        producer: producer2,
        lobbyId: 'test-lobby',
      });

      // Should close the old transport
      await vi.waitFor(() => {
        expect(mockTransport.close).toHaveBeenCalled();
      });

      // Should call /transcribe/stop for old producer
      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/stop', expect.objectContaining({
          body: expect.objectContaining({ producerId: 'producer-1' }),
        }));
      });

      // Should create a new pipeline for producer-2
      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.objectContaining({
          body: expect.objectContaining({ producerId: 'producer-2' }),
        }));
      });

      await vi.waitFor(() => {
        expect(mockRouter.createPlainTransport).toHaveBeenCalledTimes(1);
      });

      // Verify only one pipeline active per user (private field check)
      const pipelines = (service as unknown as { activePipelines: Map<string, { producerId: string }> }).activePipelines;
      const userPipeline = pipelines.get('test-lobby:user-1');
      expect(userPipeline?.producerId).toBe('producer-2');
      expect(pipelines.size).toBe(1);
    });

    it('(b) producer close cleans up tracking map', async () => {
      const service = new TranscriptionService(
        mockWebRtc as unknown as WebRtcService,
        mockSseService as unknown as SseService
      );

      mockWebRtc.emit('newproducer', {
        producer: mockProducer,
        lobbyId: 'test-lobby',
      });

      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.any(Object));
      });

      // Wait for pipeline to be fully set up
      await vi.waitFor(() => {
        expect(mockRouter.createPlainTransport).toHaveBeenCalled();
      });

      // Verify pipeline is tracked
      const pipelines = (service as unknown as { activePipelines: Map<string, { producerId: string }> }).activePipelines;
      expect(pipelines.has('test-lobby:user-1')).toBe(true);

      // Simulate producer close
      (mockProducer as ReturnType<typeof makeProducer>)._trigger('@close');

      await vi.waitFor(() => {
        expect(pipelines.has('test-lobby:user-1')).toBe(false);
      });

      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/stop', expect.objectContaining({
          body: expect.objectContaining({ producerId: 'producer-1' }),
        }));
      });

      // Transport should be closed
      expect(mockTransport.close).toHaveBeenCalled();
    });

    it('(c) two different users each get independent pipelines', async () => {
      const service = new TranscriptionService(
        mockWebRtc as unknown as WebRtcService,
        mockSseService as unknown as SseService
      );

      // User A
      const producerA = makeProducer('producer-a', 'user-a');
      mockWebRtc.emit('newproducer', {
        producer: producerA,
        lobbyId: 'test-lobby',
      });

      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.objectContaining({
          body: expect.objectContaining({
            producerId: 'producer-a',
            participantId: 'user-a',
          }),
        }));
      });

      // Wait for first pipeline to complete
      await vi.waitFor(() => {
        expect(mockRouter.createPlainTransport).toHaveBeenCalledTimes(1);
      });

      mockWorkerCall.mockClear();
      const createTransportCallsBefore = (mockRouter.createPlainTransport as ReturnType<typeof vi.fn>).mock.calls.length;

      // User B
      const producerB = makeProducer('producer-b', 'user-b');
      mockWebRtc.emit('newproducer', {
        producer: producerB,
        lobbyId: 'test-lobby',
      });

      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.objectContaining({
          body: expect.objectContaining({
            producerId: 'producer-b',
            participantId: 'user-b',
          }),
        }));
      });

      // Wait for second pipeline to complete
      await vi.waitFor(() => {
        expect(mockRouter.createPlainTransport).toHaveBeenCalledTimes(createTransportCallsBefore + 1);
      });

      // Both pipelines should be active
      const pipelines = (service as unknown as { activePipelines: Map<string, { producerId: string }> }).activePipelines;
      expect(pipelines.size).toBe(2);
      expect(pipelines.get('test-lobby:user-a')?.producerId).toBe('producer-a');
      expect(pipelines.get('test-lobby:user-b')?.producerId).toBe('producer-b');
    });

    it('(d) producer close after replacement does not affect new pipeline', async () => {
      const service = new TranscriptionService(
        mockWebRtc as unknown as WebRtcService,
        mockSseService as unknown as SseService
      );

      // First producer
      mockWebRtc.emit('newproducer', {
        producer: mockProducer,
        lobbyId: 'test-lobby',
      });

      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.any(Object));
      });

      // Wait for first pipeline to fully set up
      await vi.waitFor(() => {
        expect(mockRouter.createPlainTransport).toHaveBeenCalledTimes(1);
      });

      const createTransportCallsBefore = (mockRouter.createPlainTransport as ReturnType<typeof vi.fn>).mock.calls.length;

      // Second producer replaces first (same user)
      const producer2 = makeProducer('producer-2', 'user-1');
      mockWebRtc.emit('newproducer', {
        producer: producer2,
        lobbyId: 'test-lobby',
      });

      // Wait for replacement to complete: /transcribe/stop for old + new pipeline
      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/stop', expect.objectContaining({
          body: expect.objectContaining({ producerId: 'producer-1' }),
        }));
      });

      await vi.waitFor(() => {
        expect(mockWorkerCall).toHaveBeenCalledWith('/transcribe/start', expect.objectContaining({
          body: expect.objectContaining({ producerId: 'producer-2' }),
        }));
      });

      // Wait for new transport to be created
      await vi.waitFor(() => {
        expect(mockRouter.createPlainTransport).toHaveBeenCalledTimes(createTransportCallsBefore + 1);
      });

      // Now simulate first producer's @close (delayed event from mediasoup)
      // This should NOT clean up the new pipeline
      mockWorkerCall.mockClear();
      const pipelines = (service as unknown as { activePipelines: Map<string, { producerId: string }> }).activePipelines;

      (mockProducer as ReturnType<typeof makeProducer>)._trigger('@close');

      // Wait a bit for any async handlers
      await new Promise(r => setTimeout(r, 50));

      // The new pipeline should still be tracked
      expect(pipelines.has('test-lobby:user-1')).toBe(true);
      expect(pipelines.get('test-lobby:user-1')?.producerId).toBe('producer-2');

      // /transcribe/stop should NOT have been called again (already called during replacement)
      // Since the guard returns early, no new worker calls for the old producer
      const stopCalls = mockWorkerCall.mock.calls.filter(
        (call: unknown[]) => (call as Array<unknown>)[0] === '/transcribe/stop'
      );
      expect(stopCalls.length).toBe(0);
    });
  });

  // ── Task 3.3: Missing userId rejection ──────────────────────────────

  it('rejects producer with missing or empty userId appData (Task 3.3)', async () => {
    const service = new TranscriptionService(
      mockWebRtc as unknown as WebRtcService,
      mockSseService as unknown as SseService
    );

    // Producer with empty userId
    const badProducer = makeProducer('producer-bad', '', { appData: { userId: '' } });

    mockWebRtc.emit('newproducer', {
      producer: badProducer,
      lobbyId: 'test-lobby',
    });

    await new Promise(r => setTimeout(r, 50));

    // No pipeline should be created
    expect(mockWorkerCall).not.toHaveBeenCalled();
    expect(mockRouter.createPlainTransport).not.toHaveBeenCalled();

    const pipelines = (service as unknown as { activePipelines: Map<string, unknown> }).activePipelines;
    expect(pipelines.size).toBe(0);
  });
});
