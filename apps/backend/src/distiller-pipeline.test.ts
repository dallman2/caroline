import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from './index';
import { AutomergeService } from './services/automerge.service';
import { SyncService } from './services/sync.service';
import type { AuthService } from './services/auth.service';
import type { RedisService } from './services/redis.service';
import type { WebRtcService } from './services/webrtc.service';
import type { SseService } from './services/sse.service';
import type { LobbyRepository } from './db/lobby.repository';

vi.mock('pg', () => {
  const mockPool = {
    query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
    connect: vi.fn().mockResolvedValue({ query: vi.fn(), release: vi.fn() }),
    end: vi.fn().mockResolvedValue(undefined),
    on: vi.fn(),
  };
  return { default: { Pool: vi.fn(function() { return mockPool }) } };
});

vi.mock('ioredis', () => {
  return {
    default: vi.fn(function() {
      return {
        publish: vi.fn().mockResolvedValue(undefined),
        xadd: vi.fn().mockResolvedValue('stream-id'),
        subscribe: vi.fn().mockResolvedValue(undefined),
        on: vi.fn(),
        quit: vi.fn().mockResolvedValue(undefined),
      };
    }),
  };
});

describe('Distiller Pipeline', () => {
  let app: ReturnType<typeof createApp>;
  let mockLobbyRepo = {} as LobbyRepository;
  let syncService: SyncService;

  beforeEach(() => {
    mockLobbyRepo = {
      findById: vi.fn().mockResolvedValue(null),
      findAll: vi.fn().mockResolvedValue([]),
      countByCreator: vi.fn().mockResolvedValue(0),
      update: vi.fn(),
    } as unknown as LobbyRepository;

    const automergeService = new AutomergeService(mockLobbyRepo);
    syncService = new SyncService(automergeService);

    const mockAuthService = {
      verifyToken: vi.fn().mockReturnValue({ sub: 'user-123' }),
      checkPermission: vi.fn().mockResolvedValue(true),
    } as unknown as AuthService;

    const mockRedisService = {
      getBufferWindow: vi.fn().mockResolvedValue([]),
      appendToStream: vi.fn().mockResolvedValue('msg-1'),
    } as unknown as RedisService;

    const mockWebRtcService = { init: vi.fn().mockResolvedValue(undefined), on: vi.fn() } as unknown as WebRtcService;
    const mockSseService = {
      addClient: vi.fn(),
      broadcast: vi.fn(),
      broadcastUtterance: vi.fn(),
      replayHistory: vi.fn(),
    } as unknown as SseService;

    app = createApp(
      mockAuthService,
      mockRedisService,
      automergeService,
      syncService,
      mockWebRtcService,
      mockSseService,
    );
  });

  afterAll(() => {
    syncService.shutdown();
  });

  it('applies a create_shape tool call and modifies the Automerge doc', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'create_shape',
          args: {
            intent: 'regression test',
            shape: {
              _type: 'text',
              shapeId: 'test-shape-1',
              x: 100,
              y: 200,
              text: 'Hello from regression test',
              color: 'blue',
            },
          },
        }],
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('applied');
    expect(res.body.count).toBe(1);

    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'caroline-internal-secret');

    expect(snapshotRes.status).toBe(200);
    const doc = snapshotRes.body;
    const shape = doc.whiteboard.records['shape:test-shape-1'];
    expect(shape).toBeDefined();
    expect(shape.type).toBe('text');
    expect(typeof shape.x).toBe('number');
    expect(typeof shape.y).toBe('number');
    expect(shape.props.text).toBe('Hello from regression test');
    expect(shape.props.color).toBe('blue');
  });

  it('creates a note shape with richText, not text property', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'create_shape',
          args: {
            intent: 'Add note',
            shape: {
              _type: 'note',
              shapeId: 'note-integration',
              x: 100,
              y: 200,
              text: 'Note content from LLM',
              color: 'blue',
            },
          },
        }],
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('applied');
    expect(res.body.count).toBe(1);

    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'caroline-internal-secret');

    expect(snapshotRes.status).toBe(200);
    const shape = snapshotRes.body.whiteboard.records['shape:note-integration'];
    expect(shape).toBeDefined();
    expect(shape.type).toBe('note');
    expect(typeof shape.x).toBe('number');
    expect(typeof shape.y).toBe('number');
    expect(shape.props.text).toBeUndefined();
    expect(shape.props.richText).toBeDefined();
    expect(shape.props.richText.content[0].content[0].text).toBe('Note content from LLM');
    expect(shape.props.color).toBe('blue');
  });

  it('creates a geo (rectangle) shape through the pipeline', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'create_shape',
          args: {
            intent: 'Add box',
            shape: {
              _type: 'rectangle',
              shapeId: 'geo-integration',
              x: 50,
              y: 60,
              w: 300,
              h: 200,
              text: 'Geo text',
              color: 'red',
              fill: 'solid',
            },
          },
        }],
      });

    expect(res.status).toBe(200);
    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'caroline-internal-secret');

    const shape = snapshotRes.body.whiteboard.records['shape:geo-integration'];
    expect(shape).toBeDefined();
    expect(shape.type).toBe('geo');
    expect(shape.props.geo).toBe('rectangle');
    expect(shape.props.text).toBeUndefined();
    expect(shape.props.richText).toBeDefined();
    expect(shape.props.richText.content[0].content[0].text).toBe('Geo text');
    expect(shape.props.h).toBe(200);
  });

  it('creates an arrow shape through the pipeline', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'create_shape',
          args: {
            intent: 'Draw arrow',
            shape: {
              _type: 'arrow',
              shapeId: 'arrow-integration',
              x1: 0,
              y1: 0,
              x2: 400,
              y2: 200,
              color: 'red',
            },
          },
        }],
      });

    expect(res.status).toBe(200);
    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'caroline-internal-secret');

    const shape = snapshotRes.body.whiteboard.records['shape:arrow-integration'];
    expect(shape).toBeDefined();
    expect(shape.type).toBe('arrow');
    expect(shape.props.text).toBeUndefined();
    expect(shape.props.arrowheadEnd).toBe('arrow');
    expect(shape.props.start).toBeDefined();
    expect(shape.props.end).toBeDefined();
  });

  it('returns 401 for incorrect PSK', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'wrong-secret')
      .send({ toolCalls: [] });
    expect(res.status).toBe(401);
  });

  it('returns 400 for missing toolCalls', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({});
    expect(res.status).toBe(400);
  });

  it('returns 400 when all tool calls fail validation', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'create_shape',
          args: { invalid: true },
        }],
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No valid tool calls provided');
  });

  it('updates an existing shape via update_shape tool call', async () => {
    await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'create_shape',
          args: {
            intent: 'test',
            shape: { _type: 'text', shapeId: 'test-shape-2', x: 100, y: 200, text: 'Original' },
          },
        }],
      });

    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'update_shape',
          args: {
            intent: 'test',
            update: { shapeId: 'test-shape-2', text: 'Updated text' },
          },
        }],
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('applied');

    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'caroline-internal-secret');

    const shape = snapshotRes.body.whiteboard.records['shape:test-shape-2'];
    expect(shape).toBeDefined();
    expect(shape.props.text).toBe('Updated text');
  });

  it('deletes a shape via delete_shape tool call', async () => {
    await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'create_shape',
          args: {
            intent: 'test',
            shape: { _type: 'text', shapeId: 'test-shape-3', x: 100, y: 200, text: 'To delete' },
          },
        }],
      });

    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'caroline-internal-secret')
      .send({
        toolCalls: [{
          name: 'delete_shape',
          args: { intent: 'test', shapeId: 'test-shape-3' },
        }],
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('applied');

    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'caroline-internal-secret');

    expect(snapshotRes.body.whiteboard.records['shape:test-shape-3']).toBeUndefined();
  });

  describe('coercion of LLM-generated tool calls', () => {
    it('coerces wrong tool name casing and creates shape', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'CreateShape',
            args: {
              intent: 'test',
              shape: { _type: 'text', x: 0, y: 0, shapeId: 'coerce-1', text: 'cased name' },
            },
          }],
        });

      expect(res.status).toBe(200);
      expect(res.body.count).toBe(1);

      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-1'];
      expect(shape).toBeDefined();
      expect(shape.props.text).toBe('cased name');
    });

    it('coerces wrong _type casing (Text -> text)', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'create_shape',
            args: {
              intent: 'test',
              shape: { _type: 'Text', x: 0, y: 0, shapeId: 'coerce-2', text: 'cased type' },
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-2'];
      expect(shape).toBeDefined();
      expect(shape.type).toBe('text');
    });

    it('coerces string numbers to numbers', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'create_shape',
            args: {
              intent: 'test',
              shape: { _type: 'text', x: '150', y: '300', shapeId: 'coerce-3', text: 'str nums' },
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-3'];
      expect(shape).toBeDefined();
      expect(typeof shape.x).toBe('number');
      expect(typeof shape.y).toBe('number');
    });

    it('coerces geo shape with string w/h', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'create_shape',
            args: {
              intent: 'test',
              shape: { _type: 'rectangle', x: 0, y: 0, shapeId: 'coerce-4', w: '200', h: '150' },
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-4'];
      expect(shape).toBeDefined();
      expect(shape.props.w).toBe(200);
      expect(shape.props.h).toBe(150);
    });

    it('coerces arrow with string coordinates', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'create_shape',
            args: {
              intent: 'test',
              shape: { _type: 'arrow', shapeId: 'coerce-arrow', x1: '0', y1: '50', x2: '300', y2: '200' },
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-arrow'];
      expect(shape).toBeDefined();
      expect(shape.type).toBe('arrow');
    });

    it('coerces cased color enum', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'create_shape',
            args: {
              intent: 'test',
              shape: { _type: 'text', x: 0, y: 0, shapeId: 'coerce-5', color: 'Light-Blue' },
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-5'];
      expect(shape).toBeDefined();
      expect(shape.props.color).toBe('light-blue');
    });

    it('coerces cased fill enum on geo shape', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'create_shape',
            args: {
              intent: 'test',
              shape: { _type: 'rectangle', x: 0, y: 0, shapeId: 'coerce-6', fill: 'Solid' },
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-6'];
      expect(shape).toBeDefined();
      expect(shape.props.fill).toBe('solid');
    });

    it('coerces string "null" to null for fromId', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'create_shape',
            args: {
              intent: 'test',
              shape: { _type: 'arrow', shapeId: 'coerce-null', fromId: 'null', toId: 'null' },
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-null'];
      expect(shape).toBeDefined();
    });

    it('applies mixed valid and coercible calls in same batch', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [
            {
              name: 'create_shape',
              args: {
                intent: 'valid',
                shape: { _type: 'text', x: 0, y: 0, shapeId: 'mixed-valid', text: 'hello' },
              },
            },
            {
              name: 'CreateShape',
              args: {
                intent: 'coerced',
                shape: { _type: 'Text', x: '50', y: '50', shapeId: 'mixed-coerced', text: 'world' },
              },
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.count).toBe(2);

      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      const valid = snapshotRes.body.whiteboard.records['shape:mixed-valid'];
      const coerced = snapshotRes.body.whiteboard.records['shape:mixed-coerced'];
      expect(valid).toBeDefined();
      expect(coerced).toBeDefined();
    });

    it('still returns 400 for structurally unfixable calls', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'create_shape',
            args: { intent: 'test' },
          }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('No valid tool calls provided');
      expect(res.body.failures).toBeDefined();
      expect(res.body.failures).toHaveLength(1);
      expect(res.body.failures[0].success).toBe(false);
    });

    it('still returns 400 for unknown tool name', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [{
            name: 'draw_shape',
            args: { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' } },
          }],
        });

      expect(res.status).toBe(400);
      expect(res.body.failures).toBeDefined();
    });
  });

  describe('full pipeline integration', () => {
    it('applies partial batch (one valid, one invalid)', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [
            {
              name: 'create_shape',
              args: { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'partial-valid', text: 'good' } },
            },
            {
              name: 'create_shape',
              args: { intent: 'bad' },
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.count).toBe(1);

      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'caroline-internal-secret');

      expect(snapshotRes.body.whiteboard.records['shape:partial-valid']).toBeDefined();
    });

    it('returns 400 with failures array when all calls fail', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'caroline-internal-secret')
        .send({
          toolCalls: [
            {
              name: 'create_shape',
              args: { intent: 'bad1' },
            },
            {
              name: 'update_shape',
              args: { intent: 'bad2', update: {} },
            },
          ],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('No valid tool calls provided');
      expect(res.body.failures).toBeDefined();
      expect(res.body.failures).toHaveLength(2);
      expect(res.body.failures[0].name).toBe('create_shape');
      expect(res.body.failures[1].name).toBe('update_shape');
      expect(res.body.failures[0].success).toBe(false);
      expect(res.body.failures[1].success).toBe(false);
    });
  });
});
