import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from './index';
import type { AuthService } from './services/auth.service';
import type { RedisService } from './services/redis.service';
import type { AutomergeService } from './services/automerge.service';
import type { SyncService } from './services/sync.service';

describe('Ingress Smoke Tests', () => {
  let app: ReturnType<typeof createApp>['app'];
  let mockAuthService: Record<string, ReturnType<typeof vi.fn>>;
  let mockRedisService: Record<string, ReturnType<typeof vi.fn>>;
  let mockAutomergeService: Record<string, ReturnType<typeof vi.fn>>;
  let mockSyncService: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    mockAuthService = {
      verifyToken: vi.fn().mockReturnValue({ sub: 'user-123', email: 'test@example.com' }),
      generateToken: vi.fn().mockReturnValue('dummy-token'),
      checkPermission: vi.fn().mockResolvedValue(true)
    };
    mockRedisService = {
      appendToStream: vi.fn().mockResolvedValue('msg-123')
    };
    mockAutomergeService = {
      loadSnapshot: vi.fn().mockResolvedValue(null),
      startMaintenanceLoop: vi.fn(),
      setMaintenanceLockProvider: vi.fn(),
      saveSnapshot: vi.fn().mockResolvedValue(undefined),
    };
    mockSyncService = {
      kickUser: vi.fn(),
      acquireMaintenanceLock: vi.fn().mockResolvedValue(vi.fn()),
      shutdown: vi.fn().mockResolvedValue(0),
    };

    const result = createApp(
      mockAuthService as unknown as AuthService,
      mockRedisService as unknown as RedisService,
      mockAutomergeService as unknown as AutomergeService,
      mockSyncService as unknown as SyncService
    );
    app = result.app;
  });

  it('POST /api/v1/ingress/lobby/:id/telemetry should return 202 and append to stream', async () => {
    const res = await request(app)
      .post('/api/v1/ingress/lobby/test-lobby/telemetry')
      .set('Authorization', 'Bearer valid-token')
      .send({
        type: 'transcript',
        content: 'Hello world'
      });
    
    expect(res.status).toBe(202);
    expect(res.body.status).toBe('accepted');
    expect(mockRedisService.appendToStream).toHaveBeenCalledWith(
      'test-lobby',
      expect.objectContaining({
        userId: 'user-123',
        lobbyId: 'test-lobby',
        type: 'transcript',
        content: 'Hello world'
      })
    );
  });

  it('POST /api/v1/ingress/lobby/:id/telemetry should return 400 if missing data', async () => {
    const res = await request(app)
      .post('/api/v1/ingress/lobby/test-lobby/telemetry')
      .set('Authorization', 'Bearer valid-token')
      .send({
        type: 'transcript'
        // missing content
      });
    
    expect(res.status).toBe(400);
  });
});
