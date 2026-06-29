// @low-signal: mocks mediasoup (WebRtcService stub; transcription pipeline not exercised)
import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../index';
import type { AuthService } from '../services/auth.service';
import type { WebRtcService } from '../services/webrtc.service';

describe('WebRTC Routes — produce identity injection', () => {
  let app: ReturnType<typeof createApp>['app'];
  let capturedAppData: Record<string, unknown>[] = [];
  let mockWebrtcService: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    capturedAppData = [];

    mockWebrtcService = {
      produce: vi.fn().mockImplementation(
        (_lobbyId: string, _transportId: string, _kind: string, _rtpParameters: unknown, appData: Record<string, unknown>) => {
          capturedAppData.push(appData);
          return Promise.resolve({
            id: `producer-${capturedAppData.length}`,
            kind: _kind,
            appData,
            on: vi.fn(),
            close: vi.fn(),
            rtpParameters: { codecs: [] },
            paused: false,
            resume: vi.fn().mockResolvedValue(undefined),
          });
        }
      ),
      on: vi.fn(),
      getOrCreateRouter: vi.fn().mockResolvedValue({
        id: 'router-test',
        rtpCapabilities: { codecs: [] },
        createWebRtcTransport: vi.fn().mockResolvedValue({
          id: 'transport-test',
          iceParameters: {},
          iceCandidates: [],
          dtlsParameters: {},
          on: vi.fn(),
          close: vi.fn(),
          connect: vi.fn().mockResolvedValue(undefined),
          produce: vi.fn().mockResolvedValue({
            id: 'producer-test',
            kind: 'audio',
            appData: {},
            on: vi.fn(),
            close: vi.fn(),
            rtpParameters: { codecs: [] },
            paused: false,
            resume: vi.fn().mockResolvedValue(undefined),
          }),
          consume: vi.fn(),
        }),
      }),
      createTransport: vi.fn().mockResolvedValue({
        id: 'transport-test',
        iceParameters: { usernameFragment: 'test', password: 'test', iceLite: true },
        iceCandidates: [],
        dtlsParameters: { role: 'server', fingerprints: [] },
        on: vi.fn(),
        close: vi.fn(),
        connect: vi.fn().mockResolvedValue(undefined),
        produce: vi.fn().mockResolvedValue({
          id: 'producer-test',
          appData: {},
          on: vi.fn(),
          close: vi.fn(),
        }),
        consume: vi.fn(),
      }),
      getProducersForLobby: vi.fn().mockReturnValue([]),
      getProducer: vi.fn().mockReturnValue(undefined),
      consume: vi.fn().mockResolvedValue({
        id: 'consumer-test',
        kind: 'audio',
        producerId: 'prod-test',
        on: vi.fn(),
        close: vi.fn(),
      }),
      connectTransport: vi.fn().mockResolvedValue(undefined),
      getRouterRtpCapabilities: vi.fn().mockResolvedValue({ codecs: [] }),
    };

    const mockAuthService = {
      verifyToken: vi.fn().mockReturnValue({ sub: 'user-a', id: 'user-a' }),
      generateToken: vi.fn().mockReturnValue('dummy-token'),
      checkPermission: vi.fn().mockResolvedValue(true),
    };

    const result = createApp(
      mockAuthService as unknown as AuthService,
      undefined,
      undefined,
      undefined,
      mockWebrtcService as unknown as WebRtcService,
      undefined,
      undefined,
      undefined,
    );
    app = result.app;
  });

  describe('POST /api/v1/webrtc/transport/:id/produce', () => {
    it('returns 401 when no auth token is provided', async () => {
      const res = await request(app)
        .post('/api/v1/webrtc/transport/transport-test/produce')
        .send({ kind: 'audio', rtpParameters: { codecs: [] }, appData: {}, lobbyId: 'lobby-1' });

      expect(res.status).toBe(401);
      expect(capturedAppData).toHaveLength(0);
    });

    it('injects JWT-verified userId into appData, overriding client-supplied value', async () => {
      const res = await request(app)
        .post('/api/v1/webrtc/transport/transport-test/produce')
        .set('Authorization', 'Bearer valid-token')
        .send({
          kind: 'audio',
          rtpParameters: { codecs: [] },
          appData: { userId: 'attacker' },
          lobbyId: 'lobby-1',
        });

      expect(res.status).toBe(200);
      expect(capturedAppData).toHaveLength(1);
      expect(capturedAppData[0]!['userId']).toBe('user-a');
      expect(capturedAppData[0]!['lobbyId']).toBe('lobby-1');
    });

    it('produces correct userId per JWT sub for two different users', async () => {
      // First produce as user-a
      let res = await request(app)
        .post('/api/v1/webrtc/transport/transport-test/produce')
        .set('Authorization', 'Bearer token-a')
        .send({
          kind: 'audio',
          rtpParameters: { codecs: [] },
          appData: {},
          lobbyId: 'lobby-1',
        });

      expect(res.status).toBe(200);
      expect(capturedAppData[0]!['userId']).toBe('user-a');

      // Update mock to return user-b
      const mockAuthService = {
        verifyToken: vi.fn().mockReturnValue({ sub: 'user-b', id: 'user-b' }),
        generateToken: vi.fn().mockReturnValue('dummy-token'),
        checkPermission: vi.fn().mockResolvedValue(true),
      };
      const result = createApp(
        mockAuthService as unknown as AuthService,
        undefined,
        undefined,
        undefined,
        mockWebrtcService as unknown as WebRtcService,
        undefined,
        undefined,
        undefined,
      );

      res = await request(result.app)
        .post('/api/v1/webrtc/transport/transport-test/produce')
        .set('Authorization', 'Bearer token-b')
        .send({
          kind: 'audio',
          rtpParameters: { codecs: [] },
          appData: { userId: 'attacker-again' },
          lobbyId: 'lobby-1',
        });

      expect(res.status).toBe(200);
      expect(capturedAppData[1]!['userId']).toBe('user-b');
    });
  });
});
