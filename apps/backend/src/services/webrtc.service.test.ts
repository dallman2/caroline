import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WebRtcService } from './webrtc.service';
import * as mediasoup from 'mediasoup';

vi.mock('mediasoup', () => {
  const createWorker = vi.fn();

  return {
    createWorker,
    types: {},
  };
});

const mockMediasoup = mediasoup as unknown as { createWorker: ReturnType<typeof vi.fn> };

function createMockTransport(id: string) {
  const transport = {
    id,
    iceParameters: { ice: 'params' },
    iceCandidates: [],
    dtlsParameters: { dtls: 'params' },
    produce: vi.fn(),
    consume: vi.fn(),
    connect: vi.fn().mockResolvedValue(undefined),
    on: vi.fn(),
    close: vi.fn(function(this: { on: ReturnType<typeof vi.fn> }) {
      const calls = (this.on as any).mock?.calls || [];
      for (const call of calls as unknown[][]) {
          if (call[0] === '@close') {
            try { (call[1] as () => void)(); } catch { /* ignore */ }
          }
      }
    }),
  };
  return transport;
}

function createMockProducer(id: string, kind: string, userId: string) {
  const producer = {
    id,
    kind,
    paused: false,
    appData: { userId },
    rtpParameters: { codecs: [{ mimeType: kind === 'audio' ? 'audio/opus' : 'video/VP8', payloadType: 100 }] },
    resume: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn().mockResolvedValue(undefined),
    close: vi.fn(),
    on: vi.fn(),
  };
  return producer;
}

describe('WebRtcService', () => {
  let service: WebRtcService;

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock worker: returns a mock router
    const mockRouter = {
      rtpCapabilities: { codecs: [], headerExtensions: [] },
      createWebRtcTransport: vi.fn(),
    };

    const mockWorker = {
      pid: 1,
      createRouter: vi.fn().mockResolvedValue(mockRouter),
      on: vi.fn(),
    };

    mockMediasoup.createWorker.mockResolvedValue(mockWorker);

    mockRouter.createWebRtcTransport.mockImplementation((opts: Record<string, unknown>) => {
      const id = `transport-${Math.random().toString(36).slice(2, 6)}`;
      const t = createMockTransport(id);
      (t as any).appData = opts.appData || {};
      return Promise.resolve(t);
    });

    service = new WebRtcService();
  });

  describe('getProducersForLobby', () => {
    it('returns empty array when no producers in any lobby', () => {
      expect(service.getProducersForLobby('lobby-1')).toEqual([]);
    });

    it('returns only producers from the specified lobby', async () => {
      await service.init();

      const t1 = await service.createTransport('lobby-1', 'user-a');
      const t2 = await service.createTransport('lobby-2', 'user-b');

      // Create a producer in lobby-1
      (t1 as any).produce.mockImplementation((opts: { appData?: Record<string, unknown> }) => {
        const p = createMockProducer('prod-1', 'audio', 'user-a');
        (p as any).appData = { ...p.appData, ...opts.appData };
        return Promise.resolve(p);
      });
      await service.produce('lobby-1', t1.id, 'audio', { codecs: [] }, { userId: 'user-a' });

      // Create a producer in lobby-2
      (t2 as any).produce.mockImplementation((opts: { appData?: Record<string, unknown> }) => {
        const p = createMockProducer('prod-2', 'video', 'user-b');
        (p as any).appData = { ...p.appData, ...opts.appData };
        return Promise.resolve(p);
      });
      await service.produce('lobby-2', t2.id, 'video', { codecs: [] }, { userId: 'user-b' });

      const lobby1Producers = service.getProducersForLobby('lobby-1');
      expect(lobby1Producers).toHaveLength(1);
      expect(lobby1Producers[0]!.id).toBe('prod-1');
      expect(lobby1Producers[0]!.kind).toBe('audio');
      expect(lobby1Producers[0]!.userId).toBe('user-a');

      const lobby2Producers = service.getProducersForLobby('lobby-2');
      expect(lobby2Producers).toHaveLength(1);
      expect(lobby2Producers[0]!.id).toBe('prod-2');
    });
  });

  describe('getProducer', () => {
    it('returns undefined for unknown producerId', () => {
      expect(service.getProducer('nonexistent')).toBeUndefined();
    });

    it('returns the producer for a known producerId', async () => {
      await service.init();
      const t = await service.createTransport('lobby-1', 'user-a');
      (t as any).produce.mockImplementation((opts: { appData?: Record<string, unknown> }) => {
        const p = createMockProducer('prod-1', 'audio', 'user-a');
        (p as any).appData = { ...p.appData, ...opts.appData };
        return Promise.resolve(p);
      });
      await service.produce('lobby-1', t.id, 'audio', { codecs: [] }, { userId: 'user-a' });

      const found = service.getProducer('prod-1');
      expect(found).toBeDefined();
      expect(found!.id).toBe('prod-1');
      expect(found!.kind).toBe('audio');
    });
  });

  describe('createTransport', () => {
    it('stores userId on transport appData', async () => {
      await service.init();
      const t = await service.createTransport('lobby-1', 'user-xyz');

      expect((t as any).appData.userId).toBe('user-xyz');
      expect((t as any).appData.lobbyId).toBe('lobby-1');
    });

    it('emits transportcreated event', async () => {
      await service.init();
      const listener = vi.fn();
      service.on('transportcreated', listener);

      await service.createTransport('lobby-1', 'user-a');

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-a', lobbyId: 'lobby-1' })
      );
    });
  });

  describe('transportclose event', () => {
    it('emits transportclosed when transport closes', async () => {
      await service.init();
      const listener = vi.fn();
      service.on('transportclosed', listener);

      const t = await service.createTransport('lobby-1', 'user-a');
      t.close();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-a', lobbyId: 'lobby-1', transportId: t.id })
      );
    });
  });

  describe('producer events', () => {
    it('emits newproducer when producer is created', async () => {
      await service.init();
      const listener = vi.fn();
      service.on('newproducer', listener);

      const t = await service.createTransport('lobby-1', 'user-a');
      (t as any).produce.mockImplementation((opts: { appData?: Record<string, unknown> }) => {
        const p = createMockProducer('prod-1', 'audio', 'user-a');
        (p as any).appData = { ...p.appData, ...opts.appData };
        return Promise.resolve(p);
      });

      await service.produce('lobby-1', t.id, 'audio', { codecs: [] }, { userId: 'user-a' });

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({
          producer: expect.objectContaining({ id: 'prod-1' }),
          lobbyId: 'lobby-1',
        })
      );
    });

    it('emits producerclosed when producer closes', async () => {
      await service.init();
      const listener = vi.fn();
      service.on('producerclosed', listener);

      const t = await service.createTransport('lobby-1', 'user-a');
      let produced: ReturnType<typeof createMockProducer> | null = null;
      (t as any).produce.mockImplementation((opts: { appData?: Record<string, unknown> }) => {
        const p = createMockProducer('prod-1', 'audio', 'user-a');
        (p as any).appData = { ...p.appData, ...opts.appData };
        produced = p;
        return Promise.resolve(p);
      });
      await service.produce('lobby-1', t.id, 'audio', { codecs: [] }, { userId: 'user-a' });

      // Simulate the producer close event
      const closeCallbacks = (produced!.on as any).mock.calls.filter((c: unknown[]) => c[0] === '@close');
      expect(closeCallbacks.length).toBeGreaterThan(0);
      closeCallbacks[0][1]();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({
          producerId: 'prod-1',
          lobbyId: 'lobby-1',
          kind: 'audio',
        })
      );
    });
  });

  describe('consume', () => {
    it('returns a consumer when valid transport and producer exist', async () => {
      await service.init();
      const t = await service.createTransport('lobby-1', 'user-a');
      const mockConsumer = { id: 'consumer-1', kind: 'audio', producerId: 'prod-1', on: vi.fn(), close: vi.fn() };
      (t as any).consume.mockResolvedValue(mockConsumer);

      const consumer = await service.consume(t.id, 'prod-1', { codecs: [], headerExtensions: [] });

      expect(consumer).toBeDefined();
      expect(consumer.id).toBe('consumer-1');
      expect((t as any).consume).toHaveBeenCalledWith({
        producerId: 'prod-1',
        rtpCapabilities: { codecs: [], headerExtensions: [] },
      });
    });

    it('throws when transport is not found', async () => {
      await expect(
        service.consume('nonexistent', 'prod-1', { codecs: [], headerExtensions: [] })
      ).rejects.toThrow('Transport nonexistent not found');
    });

    it('rejects when producer does not exist on router (mediasoup error)', async () => {
      await service.init();
      const t = await service.createTransport('lobby-1', 'user-a');
      (t as any).consume.mockRejectedValue(new Error('Producer not found'));

      await expect(
        service.consume(t.id, 'nonexistent-prod', { codecs: [], headerExtensions: [] })
      ).rejects.toThrow('Producer not found');
    });
  });
});
