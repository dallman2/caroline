import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest';
import { WebRtcService } from './webrtc.service';
import { MediasoupSupervisor } from './mediasoup-supervisor';

const OPUS_PT = 100;
const VP8_PT = 101;
const SSRC_AUDIO = 12345678;
const SSRC_VIDEO = 12345679;

const audioRtpParameters = {
  codecs: [{ mimeType: 'audio/opus', payloadType: OPUS_PT, clockRate: 48000, channels: 2 }],
  encodings: [{ ssrc: SSRC_AUDIO }],
};

const videoRtpParameters = {
  codecs: [{ mimeType: 'video/VP8', payloadType: VP8_PT, clockRate: 90000 }],
  encodings: [{ ssrc: SSRC_VIDEO }],
};

describe('WebRtcService', () => {
  let mediasoup: typeof import('mediasoup') | null = null;
  let mediasoupAvailable = false;

  beforeAll(async () => {
    try {
      mediasoup = await import('mediasoup');
      const w = await mediasoup.createWorker({
        logLevel: 'warn',
        rtcMinPort: 40220,
        rtcMaxPort: 40222,
      });
      await w.close();
      mediasoupAvailable = true;
    } catch {
      console.warn('Skipping webrtc.service test: mediasoup native deps unavailable');
    }
  });

  let service: WebRtcService;
  let supervisor: MediasoupSupervisor;

  beforeEach(async () => {
    vi.clearAllMocks();
    if (!mediasoupAvailable || !mediasoup) return;

    supervisor = new MediasoupSupervisor();
    await supervisor.init({ rtcMinPort: 40220, rtcMaxPort: 40222 });
    service = new WebRtcService(supervisor);
  });

  afterEach(async () => {
    if (supervisor) {
      try { await supervisor.shutdown(); } catch { /* ignore */ }
    }
  });

  describe('getProducersForLobby', () => {
    it('returns empty array when no producers in any lobby', () => {
      if (!mediasoupAvailable) return;

      expect(service.getProducersForLobby('lobby-1')).toEqual([]);
    });

    it('returns only producers from the specified lobby', async () => {
      if (!mediasoupAvailable) return;

      const t1 = await service.createTransport('lobby-1', 'user-a');
      const t2 = await service.createTransport('lobby-2', 'user-b');

      await service.produce('lobby-1', t1.id, 'audio', audioRtpParameters, { userId: 'user-a' });
      await service.produce('lobby-2', t2.id, 'video', videoRtpParameters, { userId: 'user-b' });

      const lobby1Producers = service.getProducersForLobby('lobby-1');
      expect(lobby1Producers).toHaveLength(1);
      expect(lobby1Producers[0]!.kind).toBe('audio');
      expect(lobby1Producers[0]!.userId).toBe('user-a');

      const lobby2Producers = service.getProducersForLobby('lobby-2');
      expect(lobby2Producers).toHaveLength(1);
      expect(lobby2Producers[0]!.kind).toBe('video');
      expect(lobby2Producers[0]!.userId).toBe('user-b');
    });
  });

  describe('getProducer', () => {
    it('returns undefined for unknown producerId', () => {
      if (!mediasoupAvailable) return;

      expect(service.getProducer('nonexistent')).toBeUndefined();
    });

    it('returns the producer for a known producerId', async () => {
      if (!mediasoupAvailable) return;

      const t = await service.createTransport('lobby-1', 'user-a');
      const produced = await service.produce('lobby-1', t.id, 'audio', audioRtpParameters, { userId: 'user-a' });

      const found = service.getProducer(produced.id);
      expect(found).toBeDefined();
      expect(found!.id).toBe(produced.id);
      expect(found!.kind).toBe('audio');
    });
  });

  describe('createTransport', () => {
    it('stores userId on transport appData', async () => {
      if (!mediasoupAvailable) return;

      const t = await service.createTransport('lobby-1', 'user-xyz');

      expect(t.appData).toBeDefined();
      expect((t.appData as Record<string, unknown>).userId).toBe('user-xyz');
      expect((t.appData as Record<string, unknown>).lobbyId).toBe('lobby-1');
    });

    it('emits transportcreated event', async () => {
      if (!mediasoupAvailable) return;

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
      if (!mediasoupAvailable) return;

      const listener = vi.fn();
      service.on('transportclosed', listener);

      const t = await service.createTransport('lobby-1', 'user-a');
      t.close();

      // real mediasoup emits @close asynchronously — wait for the event
      await vi.waitFor(() => {
        expect(listener).toHaveBeenCalledTimes(1);
      }, { timeout: 2000 });

      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-a', lobbyId: 'lobby-1', transportId: t.id })
      );
    });
  });

  describe('producer events', () => {
    it('emits newproducer when producer is created', async () => {
      if (!mediasoupAvailable) return;

      const listener = vi.fn();
      service.on('newproducer', listener);

      const t = await service.createTransport('lobby-1', 'user-a');
      await service.produce('lobby-1', t.id, 'audio', audioRtpParameters, { userId: 'user-a' });

      expect(listener).toHaveBeenCalledTimes(1);
      const call = listener.mock.calls[0]![0];
      expect((call as Record<string, unknown>).lobbyId).toBe('lobby-1');
    });

    it('produces video kind with real VP8 codec negotiation', async () => {
      if (!mediasoupAvailable) return;

      const t = await service.createTransport('lobby-2', 'user-b');
      const producer = await service.produce('lobby-2', t.id, 'video', videoRtpParameters, { userId: 'user-b' });

      const lobbyProducers = service.getProducersForLobby('lobby-2');
      expect(lobbyProducers).toHaveLength(1);
      expect(lobbyProducers[0]!.kind).toBe('video');

      // real producer codec negotiation — prove VP8 mimeType
      expect(producer.rtpParameters.codecs).toBeDefined();
      expect(producer.rtpParameters.codecs.length).toBeGreaterThan(0);
      expect(producer.rtpParameters.codecs[0]!.mimeType).toBe('video/VP8');
    });

    it('emits producerclosed when producer closes', async () => {
      if (!mediasoupAvailable) return;

      const listener = vi.fn();
      service.on('producerclosed', listener);

      const t = await service.createTransport('lobby-1', 'user-a');
      const produced = await service.produce('lobby-1', t.id, 'audio', audioRtpParameters, { userId: 'user-a' });

      // real mediasoup Producer.close() emits @close which triggers service.producerclosed
      produced.close();

      await vi.waitFor(() => {
        expect(listener).toHaveBeenCalledTimes(1);
      }, { timeout: 2000 });

      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({
          producerId: produced.id,
          lobbyId: 'lobby-1',
          kind: 'audio',
        })
      );
    });
  });

  describe('consume', () => {
    it('returns a consumer when valid transport and producer exist', async () => {
      if (!mediasoupAvailable) return;

      const sendT = await service.createTransport('lobby-1', 'user-a');
      const producer = await service.produce('lobby-1', sendT.id, 'audio', audioRtpParameters, { userId: 'user-a' });

      const recvT = await service.createTransport('lobby-1', 'user-b');
      const routerCaps = await service.getRouterRtpCapabilities('lobby-1');

      const consumer = await service.consume(recvT.id, producer.id, routerCaps);

      expect(consumer).toBeDefined();
      expect(consumer.id).toBeTruthy();
      expect(consumer.producerId).toBe(producer.id);
      expect(consumer.kind).toBe('audio');
    });

    it('throws when transport is not found', async () => {
      if (!mediasoupAvailable) return;

      const routerCaps = await service.getRouterRtpCapabilities('lobby-1');

      await expect(
        service.consume('nonexistent', 'prod-1', routerCaps)
      ).rejects.toThrow('Transport nonexistent not found');
    });

    it('rejects when producer does not exist on router', async () => {
      if (!mediasoupAvailable) return;

      const t = await service.createTransport('lobby-1', 'user-a');
      const routerCaps = await service.getRouterRtpCapabilities('lobby-1');

      await expect(
        service.consume(t.id, 'nonexistent-prod', routerCaps)
      ).rejects.toThrow();
    });
  });
});
