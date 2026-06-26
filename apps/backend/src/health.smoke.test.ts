import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './index';

describe('Health Check Smoke Test', () => {
  it('GET /health should return 200 OK and healthy status', async () => {
    // Mock dependencies to avoid connection issues with Redis/DB during smoke test
    const mockAuthService = {} as any;
    const mockRedisService = {} as any;
    const mockAutomergeService = {
      startMaintenanceLoop: vi.fn(),
      setMaintenanceLockProvider: vi.fn(),
      saveSnapshot: vi.fn().mockResolvedValue(undefined),
    } as any;
    const mockSyncService = {
      acquireMaintenanceLock: vi.fn().mockResolvedValue(vi.fn()),
      shutdown: vi.fn().mockResolvedValue(0),
    } as any;
    const mockWebRtcService = {
      on: vi.fn(),
    } as any;
    const mockSseService = {} as any;

    const { app } = createApp(
      mockAuthService,
      mockRedisService,
      mockAutomergeService,
      mockSyncService,
      mockWebRtcService,
      mockSseService
    );

    const response = await request(app).get('/health');
    
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'healthy',
      service: 'caroline-backend'
    });
    expect(response.body.timestamp).toBeDefined();
  });
});
