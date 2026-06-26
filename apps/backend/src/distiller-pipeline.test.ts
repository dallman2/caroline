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
  let app: ReturnType<typeof createApp>['app'];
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

    const result = createApp(
      mockAuthService,
      mockRedisService,
      automergeService,
      syncService,
      mockWebRtcService,
      mockSseService,
    );
    app = result.app;
  });

  afterAll(() => {
    syncService.shutdown();
  });

  it('applies a create_concept tool call and modifies the Automerge doc', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_concept',
          args: {
            intent: 'regression test',
            _type: 'text',
            shapeId: 'test-shape-1',
            x: 100,
            y: 200,
            text: 'Hello from regression test',
            color: 'blue',
          },
        }],
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('applied');
    expect(res.body.count).toBe(1);

    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'test-secret');

    expect(snapshotRes.status).toBe(200);
    const doc = snapshotRes.body;
    const shape = doc.whiteboard.records['shape:test-shape-1'];
    expect(shape).toBeDefined();
    expect(shape.type).toBe('text');
    expect(typeof shape.x).toBe('number');
    expect(typeof shape.y).toBe('number');
    expect(shape.props.richText).toBeDefined();
    expect(shape.props.color).toBe('blue');
  });

  it('creates a note shape via create_concept with richText, not text property', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_concept',
          args: {
            intent: 'Add note',
            _type: 'note',
            shapeId: 'note-integration',
            x: 100,
            y: 200,
            text: 'Note content from LLM',
            color: 'blue',
          },
        }],
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('applied');
    expect(res.body.count).toBe(1);

    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'test-secret');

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

  it('creates a geo (rectangle) shape via create_concept through the pipeline', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_concept',
          args: {
            intent: 'Add box',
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
        }],
      });

    expect(res.status).toBe(200);
    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'test-secret');

    const shape = snapshotRes.body.whiteboard.records['shape:geo-integration'];
    expect(shape).toBeDefined();
    expect(shape.type).toBe('geo');
    expect(shape.props.geo).toBe('rectangle');
    expect(shape.props.text).toBeUndefined();
    expect(shape.props.richText).toBeDefined();
    expect(shape.props.richText.content[0].content[0].text).toBe('Geo text');
    expect(shape.props.h).toBe(200);
  });

  it('creates an arrow shape via create_arrow through the pipeline', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_arrow',
          args: {
            intent: 'Draw arrow',
            shapeId: 'arrow-integration',
            fromId: 'src',
            toId: 'dst',
            color: 'red',
          },
        }],
      });

    expect(res.status).toBe(200);
    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'test-secret');

    const shape = snapshotRes.body.whiteboard.records['shape:arrow-integration'];
    expect(shape).toBeDefined();
    expect(shape.type).toBe('arrow');
    expect(shape.props.text).toBe('');
    expect(shape.props.arrowheadEnd).toBe('arrow');
    expect(shape.props.start).toBeDefined();
    expect(shape.props.end).toBeDefined();
    expect(shape.props.kind).toBe('arc');
  });

  it('creates a frame shape via create_frame through the pipeline', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_frame',
          args: {
            intent: 'Organize concepts',
            shapeId: 'frame-integration',
            name: 'Test Frame',
            color: 'violet',
          },
        }],
      });

    expect(res.status).toBe(200);
    const snapshotRes = await request(app)
      .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
      .set('x-distiller-psk', 'test-secret');

    const shape = snapshotRes.body.whiteboard.records['shape:frame-integration'];
    expect(shape).toBeDefined();
    expect(shape.type).toBe('frame');
    expect(shape.props.name).toBe('Test Frame');
  });

  it('rejects create_arrow with missing required fromId', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_arrow',
          args: {
            intent: 'Draw arrow',
            shapeId: 'arrow-bad',
            toId: 'dst',
          },
        }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No valid tool calls provided');
  });

  it('rejects create_frame with missing required name', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_frame',
          args: {
            intent: 'Organize',
            shapeId: 'frame-bad',
          },
        }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No valid tool calls provided');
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
      .set('x-distiller-psk', 'test-secret')
      .send({});
    expect(res.status).toBe(400);
  });

  it('returns 400 when all tool calls fail validation', async () => {
    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_concept',
          args: { invalid: true },
        }],
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No valid tool calls provided');
  });

  it('updates an existing shape via update_shape tool call', async () => {
    await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_concept',
          args: {
            intent: 'test',
            _type: 'text', shapeId: 'test-shape-2', x: 100, y: 200, text: 'Original',
          },
        }],
      });

    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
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
      .set('x-distiller-psk', 'test-secret');

    const shape = snapshotRes.body.whiteboard.records['shape:test-shape-2'];
    expect(shape).toBeDefined();
    expect(shape.props.text).toBe('Updated text');
  });

  it('deletes a shape via delete_shape tool call', async () => {
    await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
      .send({
        toolCalls: [{
          name: 'create_concept',
          args: {
            intent: 'test',
            _type: 'text', shapeId: 'test-shape-3', x: 100, y: 200, text: 'To delete',
          },
        }],
      });

    const res = await request(app)
      .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
      .set('x-distiller-psk', 'test-secret')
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
      .set('x-distiller-psk', 'test-secret');

    expect(snapshotRes.body.whiteboard.records['shape:test-shape-3']).toBeUndefined();
  });

  describe('coercion of LLM-generated tool calls', () => {
    it('coerces wrong tool name casing for create_concept and creates shape', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'CreateConcept',
            args: {
              intent: 'test',
              _type: 'text', x: 0, y: 0, shapeId: 'coerce-1', text: 'cased name',
            },
          }],
        });

      expect(res.status).toBe(200);
      expect(res.body.count).toBe(1);

      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-1'];
      expect(shape).toBeDefined();
      expect(shape.props.richText).toBeDefined();
    });

    it('coerces wrong _type casing (Text -> text) for create_concept', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'create_concept',
            args: {
              intent: 'test',
              _type: 'Text', x: 0, y: 0, shapeId: 'coerce-2', text: 'cased type',
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-2'];
      expect(shape).toBeDefined();
      expect(shape.type).toBe('text');
    });

    it('coerces string numbers to numbers for create_concept', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'create_concept',
            args: {
              intent: 'test',
              _type: 'text', x: '150', y: '300', shapeId: 'coerce-3', text: 'str nums',
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-3'];
      expect(shape).toBeDefined();
      expect(typeof shape.x).toBe('number');
      expect(typeof shape.y).toBe('number');
    });

    it('coerces geo shape with string w/h via create_concept', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'create_concept',
            args: {
              intent: 'test',
              _type: 'rectangle', x: 0, y: 0, shapeId: 'coerce-4', w: '200', h: '150',
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-4'];
      expect(shape).toBeDefined();
      expect(shape.props.w).toBe(200);
      expect(shape.props.h).toBe(150);
    });

    it('coerces create_arrow with cased tool name', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'CreateArrow',
            args: {
              intent: 'test',
              shapeId: 'coerce-arrow', fromId: 'src', toId: 'dst',
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-arrow'];
      expect(shape).toBeDefined();
      expect(shape.type).toBe('arrow');
    });

    it('coerces cased color enum for create_concept', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'create_concept',
            args: {
              intent: 'test',
              _type: 'text', x: 0, y: 0, shapeId: 'coerce-5', color: 'Light-Blue',
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-5'];
      expect(shape).toBeDefined();
      expect(shape.props.color).toBe('light-blue');
    });

    it('coerces cased fill enum on geo shape via create_concept', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'create_concept',
            args: {
              intent: 'test',
              _type: 'rectangle', x: 0, y: 0, shapeId: 'coerce-6', fill: 'Solid',
            },
          }],
        });

      expect(res.status).toBe(200);
      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const shape = snapshotRes.body.whiteboard.records['shape:coerce-6'];
      expect(shape).toBeDefined();
      expect(shape.props.fill).toBe('solid');
    });

    it('applies mixed valid and coercible calls in same batch', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [
            {
              name: 'create_concept',
              args: {
                intent: 'valid',
                _type: 'text', x: 0, y: 0, shapeId: 'mixed-valid', text: 'hello',
              },
            },
            {
              name: 'CreateConcept',
              args: {
                intent: 'coerced',
                _type: 'Text', x: '50', y: '50', shapeId: 'mixed-coerced', text: 'world',
              },
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.count).toBe(2);

      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const valid = snapshotRes.body.whiteboard.records['shape:mixed-valid'];
      const coerced = snapshotRes.body.whiteboard.records['shape:mixed-coerced'];
      expect(valid).toBeDefined();
      expect(coerced).toBeDefined();
    });

    it('still returns 400 for structurally unfixable calls', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'create_concept',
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
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'draw_shape',
            args: { intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'a' },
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
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [
            {
              name: 'create_concept',
              args: { intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'partial-valid', text: 'good' },
            },
            {
              name: 'create_concept',
              args: { intent: 'bad' },
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.count).toBe(1);

      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      expect(snapshotRes.body.whiteboard.records['shape:partial-valid']).toBeDefined();
    });

    it('returns 400 with failures array when all calls fail', async () => {
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [
            {
              name: 'create_concept',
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
      expect(res.body.failures[0].name).toBe('create_concept');
      expect(res.body.failures[1].name).toBe('update_shape');
      expect(res.body.failures[0].success).toBe(false);
      expect(res.body.failures[1].success).toBe(false);
    });

    it('creates arrow with bindings through the pipeline using create_arrow', async () => {
      // Create source and target shapes first
      await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [
            {
              name: 'create_concept',
              args: {
                intent: 'Source shape',
                _type: 'text', shapeId: 'pipe-A', x: 100, y: 100, text: 'Source',
              },
            },
            {
              name: 'create_concept',
              args: {
                intent: 'Target shape',
                _type: 'rectangle', shapeId: 'pipe-B', x: 400, y: 100, w: 200, h: 100,
              },
            },
          ],
        });

      // Create arrow with bindings
      const res = await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{
            name: 'create_arrow',
            args: {
              intent: 'Connect A to B',
              shapeId: 'pipe-arr',
              fromId: 'pipe-A',
              toId: 'pipe-B',
              text: 'leads to',
            },
          }],
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('applied');

      const snapshotRes = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const doc = snapshotRes.body;
      const arrow = doc.whiteboard.records['shape:pipe-arr'];
      expect(arrow).toBeDefined();
      expect(arrow.type).toBe('arrow');
      expect(arrow.props.text).toBe('leads to');

      const startBinding = doc.whiteboard.records['binding:pipe-arr:start'];
      expect(startBinding).toBeDefined();
      expect(startBinding.toId).toBe('shape:pipe-A');

      const endBinding = doc.whiteboard.records['binding:pipe-arr:end'];
      expect(endBinding).toBeDefined();
      expect(endBinding.toId).toBe('shape:pipe-B');

      // Update arrow to reroute
      await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [
            {
              name: 'create_concept',
              args: { intent: 'New target', _type: 'ellipse', shapeId: 'pipe-C', x: 500, y: 300, w: 100, h: 80 },
            },
            {
              name: 'update_shape',
              args: { intent: 'Reroute', update: { shapeId: 'pipe-arr', toId: 'pipe-C' } },
            },
          ],
        });

      const snapshotRes2 = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      const updatedEnd = snapshotRes2.body.whiteboard.records['binding:pipe-arr:end'];
      expect(updatedEnd.toId).toBe('shape:pipe-C');

      // Delete arrow
      await request(app)
        .post('/api/v1/internal/distiller/lobby/test-lobby/distill')
        .set('x-distiller-psk', 'test-secret')
        .send({
          toolCalls: [{ name: 'delete_shape', args: { intent: 'cleanup', shapeId: 'pipe-arr' } }],
        });

      const snapshotRes3 = await request(app)
        .get('/api/v1/internal/distiller/lobby/test-lobby/snapshot')
        .set('x-distiller-psk', 'test-secret');

      expect(snapshotRes3.body.whiteboard.records['shape:pipe-arr']).toBeUndefined();
      expect(snapshotRes3.body.whiteboard.records['binding:pipe-arr:start']).toBeUndefined();
      expect(snapshotRes3.body.whiteboard.records['binding:pipe-arr:end']).toBeUndefined();
      // Source shapes still exist
      expect(snapshotRes3.body.whiteboard.records['shape:pipe-A']).toBeDefined();
      expect(snapshotRes3.body.whiteboard.records['shape:pipe-B']).toBeDefined();
      expect(snapshotRes3.body.whiteboard.records['shape:pipe-C']).toBeDefined();
    });
  });
});
