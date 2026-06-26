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

describe('Multi-Participant Integration', () => {
  let app: ReturnType<typeof createApp>['app'];
  let mockAuthService: Record<string, ReturnType<typeof vi.fn>>;
  let mockWebRtcService: Record<string, ReturnType<typeof vi.fn>>;
  let mockSseService: Record<string, ReturnType<typeof vi.fn>>;

  function authHeader(token?: string) {
    return { Authorization: `Bearer ${token || 'valid-token'}` };
  }

  beforeEach(() => {
    mockAuthService = {
      verifyToken: vi.fn().mockReturnValue({ sub: 'user-a', email: 'a@test.com' }),
      generateToken: vi.fn().mockReturnValue('dummy-token'),
      checkPermission: vi.fn().mockResolvedValue(true),
    };

    const mockTransport = {
      id: 'transport-a1',
      iceParameters: { ice: 'params' },
      iceCandidates: [],
      dtlsParameters: { dtls: 'params' },
    };

    mockWebRtcService = {
      init: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      getRouterRtpCapabilities: vi.fn().mockResolvedValue({ codecs: [], headerExtensions: [] }),
      createTransport: vi.fn().mockResolvedValue(mockTransport),
      connectTransport: vi.fn().mockResolvedValue(undefined),
      produce: vi.fn().mockResolvedValue({ id: 'producer-a1' }),
      getProducersForLobby: vi.fn().mockReturnValue([]),
      getProducer: vi.fn(),
      consume: vi.fn().mockResolvedValue({
        id: 'consumer-b1',
        producerId: 'producer-a1',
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
      saveSnapshot: vi.fn().mockResolvedValue(undefined),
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

  it('User B can discover User A producers via GET /producers', async () => {
    mockWebRtcService.getProducersForLobby!.mockReturnValue([
      { id: 'producer-a1', kind: 'audio', userId: 'user-a' },
    ]);

    const res = await request(app)
      .get('/api/v1/webrtc/lobby-1/producers')
      .set(authHeader());

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].producerId).toBe('producer-a1');
    expect(res.body[0].kind).toBe('audio');
  });

  it('User B can consume User A producer via POST /consume', async () => {
    const res = await request(app)
      .post('/api/v1/webrtc/transport/transport-b1/consume')
      .set(authHeader())
      .send({ producerId: 'producer-a1', rtpCapabilities: { codecs: [] } });

    expect(res.status).toBe(200);
    expect(res.body.producerId).toBe('producer-a1');
    expect(res.body.kind).toBe('audio');
    expect(res.body.id).toBe('consumer-b1');
  });

  it('User B transport creation links to correct userId from token', async () => {
    mockAuthService.verifyToken!.mockReturnValue({ sub: 'user-b', email: 'b@test.com' });

    await request(app)
      .post('/api/v1/webrtc/lobby-1/recv-transport')
      .set(authHeader());

    expect(mockWebRtcService.createTransport).toHaveBeenCalledWith('lobby-1', 'user-b');
  });

  it('consumer routes return 401 for unauthenticated requests', async () => {
    const endpoints = [
      { method: 'get', url: '/api/v1/webrtc/lobby-1/producers' },
      { method: 'post', url: '/api/v1/webrtc/lobby-1/recv-transport' },
    ];

    for (const ep of endpoints) {
      const res = ep.method === 'get'
        ? await request(app).get(ep.url)
        : await request(app).post(ep.url);
      expect(res.status).toBe(401);
    }

    const consumeRes = await request(app)
      .post('/api/v1/webrtc/transport/t1/consume')
      .send({ producerId: 'p1', rtpCapabilities: {} });
    expect(consumeRes.status).toBe(401);
  });
});
