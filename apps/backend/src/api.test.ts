import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from './index';

describe('API Smoke Tests', () => {
  let app: any;
  let mockAuthService: any;
  let mockRedisService: any;
  let mockAutomergeService: any;
  let mockSyncService: any;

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
      startMaintenanceLoop: vi.fn()
    };
    mockSyncService = {
      kickUser: vi.fn()
    };

    app = createApp(
      mockAuthService,
      mockRedisService,
      mockAutomergeService,
      mockSyncService
    );
  });

  it('GET /health should return 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
  });

  it('protected routes should return 401 without token', async () => {
    // Note: The middleware needs to be actually using the mockAuthService.
    // In our current implementation, createAuthMiddleware uses the authService passed to it.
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
