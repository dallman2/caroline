import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from './index';

describe('Ingress Smoke Tests', () => {
  let app: any;
  let mockAuthService: any;
  let mockRedisService: any;
  let mockAutomergeService: any;
  let mockSyncService: any;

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
