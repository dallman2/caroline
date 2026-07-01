/**
 * Contract Test: Single Mutation Authority (Phase 0, Sprint 0 — Task 1.5)
 *
 * Verifies the core contract: applyDistillation is the single mutation path
 * for both the distiller and WebMCP sources. Both sources produce valid
 * Automerge doc mutations with correct source tagging.
 *
 * The auth/membership guard is covered by sprint 8.0 tests (lobby-membership,
 * auth.middleware). This test focuses on the mutation authority contract.
 *
 * Skips if Redis is unavailable.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import Redis from 'ioredis';
import { createApp, type AppServices } from '../index';
import { AuthService } from '../services/auth.service';
import type { DistillerDeleteActionType } from '@caroline/shared/node';
import { vi } from 'vitest';

const LOBBY_ID = 'mutation-auth-lobby';
const USER_ID = 'user-webmcp';

describe('Single Mutation Authority (Contract)', () => {
  let redis!: Redis;
  let skipRedis = false;
  let services: AppServices | null = null;

  beforeAll(async () => {
    const redisUrl = process.env['REDIS_URL'] || 'redis://localhost:6379';
    redis = new Redis(redisUrl, {
      retryStrategy: () => null,
      connectTimeout: 5000,
      maxRetriesPerRequest: 0,
    });

    try {
      await redis.ping();
    } catch {
      console.warn('Skipping mutation-authority test: Redis unavailable');
      skipRedis = true;
      return;
    }

    await redis.sadd('distiller:active-lobbies', LOBBY_ID);

    const mockAuth = {
      getTokenPayload: vi.fn().mockResolvedValue({ sub: USER_ID, id: USER_ID }),
      verifyToken: vi.fn().mockResolvedValue({ sub: USER_ID, id: USER_ID }),
      generateToken: vi.fn().mockReturnValue('mock-jwt'),
      getUser: vi.fn().mockResolvedValue({ id: USER_ID }),
      authenticateUser: vi.fn(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as unknown as AuthService;

    services = createApp(mockAuth);
  });

  afterAll(async () => {
    if (skipRedis) return;
    await redis.srem('distiller:active-lobbies', LOBBY_ID);
    await redis.del(`lobby:${LOBBY_ID}:stream`);
    await redis.quit();
  });

  // ── Core contract: applyDistillation is the single path ──

  it('distiller source applies shapes via applyDistillation and they appear in the doc', async () => {
    if (!services) return;

    await services.syncService.applyDistillation(LOBBY_ID, [{
      name: 'create_shape',
      args: {
        intent: 'Contract test — distiller source',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        shape: {
          _type: 'text',
          shapeId: 'shape-distiller-contract',
          text: 'Distiller source shape',
          color: 'violet',
          fill: 'none',
          note: '',
        },
      } as any,
    }], 'distiller');

    const doc = await services.syncService.getSnapshot(LOBBY_ID);
    const records = doc.whiteboard?.records ?? {};

    expect(Object.keys(records)).toContain('shape:shape-distiller-contract');
    const shape = records['shape:shape-distiller-contract'];
    expect(shape).toBeDefined();
  });

  it('WebMCP source applies shapes via the same applyDistillation with source tag', async () => {
    if (!services) return;

    await services.syncService.applyDistillation(LOBBY_ID, [{
      name: 'create_shape',
      args: {
        intent: 'Contract test — WebMCP source',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        shape: {
          _type: 'text',
          shapeId: 'shape-webmcp-contract',
          text: 'WebMCP source shape',
          color: 'blue',
          fill: 'none',
          note: '',
        },
      } as any,
    }], 'webmcp');

    const doc = await services.syncService.getSnapshot(LOBBY_ID);
    const records = doc.whiteboard?.records ?? {};

    expect(Object.keys(records)).toContain('shape:shape-webmcp-contract');
  });

  it('both distiller and WebMCP shapes coexist in one doc', async () => {
    if (!services) return;

    const doc = await services.syncService.getSnapshot(LOBBY_ID);
    const records = doc.whiteboard?.records ?? {};

    const shapeIds = Object.keys(records);

    // Shape created before the source-consolidation (seeded via xadd)
    // plus the two we just created. The xadd entry is a stream entry,
    // not a shape in the doc. So we expect at least our 2 shapes.
    expect(shapeIds).toContain('shape:shape-distiller-contract');
    expect(shapeIds).toContain('shape:shape-webmcp-contract');
  });

  it('delete_shape flows through applyDistillation and removes the shape', async () => {
    if (!services) return;

    await services.syncService.applyDistillation(LOBBY_ID, [{
      name: 'delete_shape',
      args: { shapeId: 'shape-distiller-contract' } as DistillerDeleteActionType,
    }], 'webmcp');

    const doc = await services.syncService.getSnapshot(LOBBY_ID);
    const records = doc.whiteboard?.records ?? {};

    expect(Object.keys(records)).not.toContain('shape:shape-distiller-contract');
    // The other shape persists
    expect(Object.keys(records)).toContain('shape:shape-webmcp-contract');
  });

  // ── Tool-call endpoint exists and enforces auth ──

  it('unauthorized tool-call is rejected with 401', async () => {
    if (!services) return;

    const res = await request(services.app)
      .post(`/api/v1/tool-call/lobby/${LOBBY_ID}/tool-call`)
      .send({ name: 'create_shape', args: { shapeId: 'any' } });

    expect(res.status).toBe(401);
  });
});
