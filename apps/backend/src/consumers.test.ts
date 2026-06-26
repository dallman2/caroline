import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from './index';
import type { AuthService } from './services/auth.service';
import type { RedisService } from './services/redis.service';
import type { AutomergeService } from './services/automerge.service';
import type { WebRtcService } from './services/webrtc.service';
import type { SseService } from './services/sse.service';
import type { MuteService } from './services/mute.service';

vi.mock('ioredis', () => ({
  default: vi.fn(function() {
    return {
      publish: vi.fn().mockResolvedValue(undefined),
      xadd: vi.fn().mockResolvedValue('stream-id'),
      subscribe: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      quit: vi.fn().mockResolvedValue(undefined),
    };
  }),
}));

describe('Consumer Route Integration', () => {
  let app: ReturnType<typeof createApp>['app'];
  let mockAuthService: Record<string, ReturnType<typeof vi.fn>>;
  let mockWebRtcService: Record<string, ReturnType<typeof vi.fn>>;
  let mockSseService: Record<string, ReturnType<typeof vi.fn>>;

  function authHeader() {
    return { Authorization: 'Bearer valid-token' };
  }

  beforeEach(() => {
    mockAuthService = {
      verifyToken: vi.fn().mockReturnValue({ sub: 'user-123', email: 'test@test.com' }),
      generateToken: vi.fn().mockReturnValue('dummy-token'),
      checkPermission: vi.fn().mockResolvedValue(true),
    };

    mockWebRtcService = {
      init: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      getRouterRtpCapabilities: vi.fn().mockResolvedValue({ codecs: [], headerExtensions: [] }),
      createTransport: vi.fn().mockResolvedValue({
        id: 'transport-1',
        iceParameters: { ice: 'params' },
        iceCandidates: [],
        dtlsParameters: { dtls: 'params' },
      }),
      connectTransport: vi.fn().mockResolvedValue(undefined),
      produce: vi.fn().mockResolvedValue({ id: 'producer-1' }),
      getProducersForLobby: vi.fn().mockReturnValue([]),
      getProducer: vi.fn().mockReturnValue({ id: 'prod-1', kind: 'audio' }),
      consume: vi.fn().mockResolvedValue({
        id: 'consumer-1',
        producerId: 'prod-1',
        kind: 'audio',
        rtpParameters: { codecs: [] },
      }),
    };

    mockSseService = {
      addClient: vi.fn(),
      broadcast: vi.fn(),
      broadcastUtterance: vi.fn(),
      broadcastPeerJoined: vi.fn(),
      broadcastPeerLeft: vi.fn(),
      broadcastPeerProducer: vi.fn(),
      broadcastPeerProducerClosed: vi.fn(),
      replayHistory: vi.fn(),
    };

    const mockRedisService = {
      getBufferWindow: vi.fn().mockResolvedValue([]),
      appendToStream: vi.fn().mockResolvedValue('msg-1'),
    } as unknown as RedisService;

    const mockAutomergeService = {
      startMaintenanceLoop: vi.fn(),
      loadSnapshot: vi.fn().mockResolvedValue(null),
      setMaintenanceLockProvider: vi.fn(),
    } as unknown as AutomergeService;

    const mockSyncService = {
      kickUser: vi.fn(),
      acquireMaintenanceLock: vi.fn().mockResolvedValue(vi.fn()),
      shutdown: vi.fn().mockResolvedValue(0),
    };

    const mockMuteService = {} as unknown as MuteService;

    const result = createApp(
      mockAuthService as unknown as AuthService,
      mockRedisService,
      mockAutomergeService,
      mockSyncService as any,
      mockWebRtcService as unknown as WebRtcService,
      mockSseService as unknown as SseService,
      mockMuteService,
    );
    app = result.app;
  });

  describe('GET /api/v1/webrtc/:lobbyId/producers', () => {
    it('returns 401 without auth token', async () => {
      const res = await request(app).get('/api/v1/webrtc/lobby-1/producers');
      expect(res.status).toBe(401);
    });

    it('returns 200 and empty array when no producers', async () => {
      const res = await request(app)
        .get('/api/v1/webrtc/lobby-1/producers')
        .set(authHeader());

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it('returns 200 with populated array when producers exist', async () => {
      mockWebRtcService.getProducersForLobby!.mockReturnValue([
        { id: 'prod-1', kind: 'audio', userId: 'user-a' },
        { id: 'prod-2', kind: 'video', userId: 'user-b' },
      ]);

      const res = await request(app)
        .get('/api/v1/webrtc/lobby-1/producers')
        .set(authHeader());

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      expect(res.body[0]).toEqual({ producerId: 'prod-1', kind: 'audio', userId: 'user-a' });
      expect(res.body[1]).toEqual({ producerId: 'prod-2', kind: 'video', userId: 'user-b' });
    });
  });

  describe('POST /api/v1/webrtc/:lobbyId/recv-transport', () => {
    it('returns 401 without auth token', async () => {
      const res = await request(app).post('/api/v1/webrtc/lobby-1/recv-transport');
      expect(res.status).toBe(401);
    });

    it('returns 200 with transport params', async () => {
      const res = await request(app)
        .post('/api/v1/webrtc/lobby-1/recv-transport')
        .set(authHeader());

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('id', 'transport-1');
      expect(res.body).toHaveProperty('iceParameters');
      expect(res.body).toHaveProperty('iceCandidates');
      expect(res.body).toHaveProperty('dtlsParameters');
    });

    it('passes userId from auth token to createTransport', async () => {
      await request(app)
        .post('/api/v1/webrtc/lobby-1/recv-transport')
        .set(authHeader());

      expect(mockWebRtcService.createTransport).toHaveBeenCalledWith('lobby-1', 'user-123');
    });
  });

  describe('POST /api/v1/webrtc/transport/:transportId/consume', () => {
    it('returns 401 without auth token', async () => {
      const res = await request(app)
        .post('/api/v1/webrtc/transport/transport-1/consume')
        .send({ producerId: 'prod-1', rtpCapabilities: {} });

      expect(res.status).toBe(401);
    });

    it('returns 200 with consumer metadata', async () => {
      const res = await request(app)
        .post('/api/v1/webrtc/transport/transport-1/consume')
        .set(authHeader())
        .send({ producerId: 'prod-1', rtpCapabilities: { codecs: [] } });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('id', 'consumer-1');
      expect(res.body).toHaveProperty('producerId', 'prod-1');
      expect(res.body).toHaveProperty('kind', 'audio');
      expect(res.body).toHaveProperty('rtpParameters');
    });

    it('returns 500 when consume throws (producer not found)', async () => {
      mockWebRtcService.consume!.mockRejectedValue(new Error('Producer nonexistent not found'));

      const res = await request(app)
        .post('/api/v1/webrtc/transport/transport-1/consume')
        .set(authHeader())
        .send({ producerId: 'nonexistent', rtpCapabilities: { codecs: [] } });

      expect(res.status).toBe(500);
      expect(res.body).toHaveProperty('error', 'Producer nonexistent not found');
    });
  });
});
