import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from './index';
import type { AuthService } from './services/auth.service';
import type { RedisService } from './services/redis.service';
import type { AutomergeService } from './services/automerge.service';
import type { SyncService } from './services/sync.service';

describe('API Smoke Tests', () => {
  let app: ReturnType<typeof createApp>['app'];
  let mockAuthService: Record<string, ReturnType<typeof vi.fn>>;
  let mockRedisService: Record<string, ReturnType<typeof vi.fn>>;
  let mockAutomergeService: Record<string, ReturnType<typeof vi.fn>>;
  let mockSyncService: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    mockAuthService = {
      verifyToken: vi.fn().mockReturnValue({ sub: 'user-123' }),
      generateToken: vi.fn().mockReturnValue('dummy-token'),
      checkPermission: vi.fn().mockResolvedValue(true)
    };
    mockRedisService = {
      getBufferWindow: vi.fn().mockResolvedValue([]),
      appendToStream: vi.fn().mockResolvedValue('msg-123')
    };
    mockAutomergeService = {
      loadSnapshot: vi.fn().mockResolvedValue(null),
      startMaintenanceLoop: vi.fn(),
      setMaintenanceLockProvider: vi.fn(),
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

  it('GET /health should return 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
  });

  it('protected routes should return 401 without token', async () => {
    const res = await request(app).get('/api/v1/lobby/test-lobby/buffer');
    expect(res.status).toBe(401);
  });

  it('protected routes should return 200 with valid token', async () => {
    const res = await request(app)
      .get('/api/v1/lobby/test-lobby/buffer')
      .set('Authorization', 'Bearer valid-token');
    
    expect(res.status).toBe(200);
    expect(mockAuthService.verifyToken).toHaveBeenCalledWith('valid-token');
  });
});

