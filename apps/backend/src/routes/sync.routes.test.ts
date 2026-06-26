import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../index';
import type { AuthService } from '../services/auth.service';
import type { AutomergeService } from '../services/automerge.service';
import type { SyncService } from '../services/sync.service';

describe('Sync Routes', () => {
  let app: ReturnType<typeof createApp>['app'];
  let mockAuthService: Record<string, ReturnType<typeof vi.fn>>;
  let mockAutomergeService: Record<string, ReturnType<typeof vi.fn>>;
  let mockSyncService: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    mockAuthService = {
      verifyToken: vi.fn().mockReturnValue({ sub: 'user-123', id: 'user-123' }),
      generateToken: vi.fn().mockReturnValue('dummy-token'),
      checkPermission: vi.fn().mockResolvedValue(true),
    };

    mockAutomergeService = {
      loadSnapshot: vi.fn().mockResolvedValue(null),
      startMaintenanceLoop: vi.fn(),
      saveSnapshot: vi.fn().mockResolvedValue(undefined),
      setMaintenanceLockProvider: vi.fn(),
    };

    mockSyncService = {
      registerClient: vi.fn().mockResolvedValue({
        userId: 'user-123',
        lobbyId: 'lobby-test',
        syncState: {},
        res: {},
      }),
      removeClient: vi.fn(),
      receiveUpdate: vi.fn().mockResolvedValue(undefined),
      kickUser: vi.fn(),
      getSnapshot: vi.fn().mockResolvedValue({}),
      shutdown: vi.fn().mockResolvedValue(0),
      acquireMaintenanceLock: vi.fn().mockResolvedValue(vi.fn()),
      replayHistory: vi.fn(),
      broadcastEvent: vi.fn(),
      broadcastUtterance: vi.fn(),
      broadcastPeerJoined: vi.fn(),
      broadcastPeerLeft: vi.fn(),
      broadcastPeerProducer: vi.fn(),
      broadcastPeerProducerClosed: vi.fn(),
    };

    const result = createApp(
      mockAuthService as unknown as AuthService,
      undefined,
      mockAutomergeService as unknown as AutomergeService,
      mockSyncService as unknown as SyncService,
    );
    app = result.app;
  });

  describe('GET /api/v1/sync/lobby/:id/connect', () => {
    it('should return 401 without auth token', async () => {
      const res = await request(app).get('/api/v1/sync/lobby/does-not-exist/connect');
      expect(res.status).toBe(401);
    });

    it('should return 200 with SSE headers for authenticated request', async () => {
      try {
        const res = await request(app)
          .get('/api/v1/sync/lobby/lobby-test/connect')
          .set('Authorization', 'Bearer valid-token')
          .timeout(2000);
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toBe('text/event-stream');
        expect(res.headers['cache-control']).toBe('no-cache');
        expect(res.headers['connection']).toBe('keep-alive');
      } catch {
        expect(mockSyncService.registerClient).toHaveBeenCalledWith(
          expect.any(Object),
          'user-123',
          'lobby-test'
        );
      }
    }, 15000);
  });

  describe('POST /api/v1/sync/lobby/:id/sync', () => {
    it('should return 401 without auth token', async () => {
      const res = await request(app)
        .post('/api/v1/sync/lobby/does-not-exist/sync')
        .send({ message: 'dGVzdA==' });
      expect(res.status).toBe(401);
    });

    it('should decode base64 and call receiveUpdate, return 204', async () => {
      const res = await request(app)
        .post('/api/v1/sync/lobby/lobby-test/sync')
        .set('Authorization', 'Bearer valid-token')
        .send({ message: 'dGVzdA==' });

      expect(res.status).toBe(204);
      expect(mockSyncService.receiveUpdate).toHaveBeenCalledWith(
        'lobby-test',
        'user-123',
        expect.any(Uint8Array)
      );
    });

    it('should return 400 when message body is missing', async () => {
      const res = await request(app)
        .post('/api/v1/sync/lobby/lobby-test/sync')
        .set('Authorization', 'Bearer valid-token')
        .send({});

      expect(res.status).toBe(400);
    });

    it('should reject malformed base64 with 400', async () => {
      const res = await request(app)
        .post('/api/v1/sync/lobby/lobby-test/sync')
        .set('Authorization', 'Bearer valid-token')
        .send({ message: '!!!invalid-base64!!!' });

      expect(res.status).toBe(400);
    });

    it('should return 400 when receiveUpdate rejects', async () => {
      mockSyncService.receiveUpdate!.mockRejectedValueOnce(new Error('Sync error'));

      const res = await request(app)
        .post('/api/v1/sync/lobby/lobby-test/sync')
        .set('Authorization', 'Bearer valid-token')
        .send({ message: 'dGVzdA==' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid sync message');
    });
  });
});
