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

describe('TranscriptionService - Audio Producer Handling', () => {
  let mockTransport: Record<string, unknown>;
  let mockRouter: Record<string, unknown>;
  let mockProducer: Record<string, unknown>;
  let mockWebRtc: MockWebRtcService;
  let mockSseService: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    mockTransport = {
      id: 'transport-1',
      connect: vi.fn().mockResolvedValue(undefined),
      consume: vi.fn().mockResolvedValue({
        id: 'consumer-1',
        kind: 'audio',
        type: 'simple',
        paused: false,
        resume: vi.fn().mockResolvedValue(undefined),
        on: vi.fn(),
      }),
      close: vi.fn(),
    };

    mockRouter = {
      rtpCapabilities: {
        codecs: [{ kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2, payloadType: 100 }],
        headerExtensions: [],
      },
      createPlainTransport: vi.fn().mockResolvedValue(mockTransport),
    };

    mockProducer = {
      id: 'producer-1',
      kind: 'audio',
      paused: true,
      appData: { userId: 'user-1' },
      rtpParameters: { codecs: [{ mimeType: 'audio/opus', payloadType: 100 }] },
      resume: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
    };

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
});
