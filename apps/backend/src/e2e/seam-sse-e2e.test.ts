/**
 * Real-Seam Contract Test: Backend → SSE (Seam 4)
 *
 * Seam 4 is the weakest seam in the v1.5 real-seam matrix: existing coverage
 * uses a mock Response (sync.integration.test.ts:16 `as unknown as Response`).
 * This test closes the gap with a real http.Server + real EventSource client +
 * real AutomergeService/SyncService, exercising the full SSE socket write path
 * end-to-end. The named-event contract (peer-joined) and mutation broadcast
 * (second sync frame after applyDistillation) are verified over the wire.
 *
 * Automerge content correctness is separately verified by sync.integration.test.ts
 * (real WASM decode). This test's job is the transport: the socket works.
 *
 * Uses real AutomergeService, SyncService. Auth and membership middleware
 * are mocked to bypass auth guards.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { EventSource } from 'eventsource';
import express, { type Express } from 'express';
import { type Server } from 'node:http';
import { AutomergeService } from '../services/automerge.service';
import { SyncService, type DistillerToolCall } from '../services/sync.service';
import { createSyncRouter } from '../routes/sync.routes';
import type { AuthService } from '../services/auth.service';
import type { LobbyRepository } from '../db/lobby.repository';

const LOBBY_A = 'seam-sse-con-lobby';
const LOBBY_B = 'seam-sse-mut-lobby';
const USER_ID = 'sse-e2e-user';
const PORT = 0; // ephemeral

describe('Backend → SSE end-to-end (real socket)', () => {
  let app: Express;
  let server: Server;
  let syncService: SyncService;
  let baseUrl: string;

  beforeAll(async () => {
    const automergeService = new AutomergeService();
    syncService = new SyncService(automergeService);

    const mockAuthService = {
      verifyToken: () => ({ sub: USER_ID, email: `${USER_ID}@test.com` }),
    } as unknown as AuthService;

    const mockLobbyRepo = {
      isMember: async () => true,
    } as unknown as LobbyRepository;

    const syncRouter = createSyncRouter(
      syncService,
      mockAuthService,
      undefined,
      mockLobbyRepo,
    );

    app = express();
    app.use(express.json());
    app.use('/api/v1/sync', syncRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(PORT, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://localhost:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await syncService.shutdown();
    server?.close();
  });

  it('connect sends initial Automerge sync frame as data: <base64>', async () => {
    const urls: string[] = [];
    const connectUrl = `${baseUrl}/api/v1/sync/lobby/${LOBBY_A}/connect?token=mock-jwt`;

    const es = new EventSource(connectUrl);
    const dataReceived = new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), 3000);
      es.onmessage = (event: MessageEvent) => {
        if (event.data && event.data.length > 0) {
          urls.push(event.data);
        }
        es.close();
        clearTimeout(timer);
        resolve();
      };
      es.onerror = () => {
        es.close();
        clearTimeout(timer);
        resolve();
      };
    });

    await dataReceived;

    expect(urls.length, 'Expected at least one data: frame on connect').toBeGreaterThanOrEqual(1);

    // Verify SSE wire format: data field is base64-encoded Automerge binary
    for (const chunk of urls) {
      expect(chunk, 'SSE data must be a base64 string').toMatch(/^[A-Za-z0-9+/=]+$/);
    }
  });

  it('applyDistillation broadcasts a second Automerge sync frame over the real SSE socket', async () => {
    const frames: string[] = [];
    const connectUrl = `${baseUrl}/api/v1/sync/lobby/${LOBBY_B}/connect?token=mock-jwt`;

    const es = new EventSource(connectUrl);

    const dataReceived = new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), 6000);
      es.onmessage = (event: MessageEvent) => {
        if (event.data && event.data.length > 0) {
          frames.push(event.data);
        }
        // After the initial sync arrives, trigger a mutation to force a broadcast
        if (frames.length === 1) {
          syncService.applyDistillation(
            LOBBY_B,
            [makeTextShape('sse-mut-shape', 'SSE mutation test')],
            'webmcp',
          );
        }
        // The broadcast should produce a second sync frame
        if (frames.length >= 2) {
          es.close();
          clearTimeout(timer);
          resolve();
        }
      };
      es.onerror = () => {
        es.close();
        clearTimeout(timer);
        resolve();
      };
    });

    await dataReceived;

    expect(frames.length, 'Expected at least two sync frames: initial + mutation broadcast').toBeGreaterThanOrEqual(2);

    // Verify both frames are valid base64 Automerge sync messages
    for (const chunk of frames) {
      expect(chunk, 'SSE data must be a base64 string').toMatch(/^[A-Za-z0-9+/=]+$/);
    }

    // Verify the mutation actually landed in the in-memory doc
    const snap = await syncService.getSnapshot(LOBBY_B);
    const whiteboard = (snap as Record<string, unknown>).whiteboard as Record<string, unknown> | undefined;
    expect(whiteboard, 'Doc should contain whiteboard after distillation').toBeDefined();
    const shape = (whiteboard!.records as Record<string, unknown>)['shape:sse-mut-shape'];
    expect(shape, 'Doc should contain the shape after distillation').toBeDefined();
  });

  it('named SSE event (peer-joined) arrives with correct event type and JSON payload', async () => {
    const lobbyId = 'seam-sse-peer-lobby';
    const connectUrl = `${baseUrl}/api/v1/sync/lobby/${lobbyId}/connect?token=mock-jwt`;
    const namedEvents: { type: string; data: string }[] = [];

    const es = new EventSource(connectUrl);

    const dataReceived = new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), 4000);
      es.addEventListener('peer-joined', (event: MessageEvent) => {
        namedEvents.push({
          type: event.type,
          data: typeof event.data === 'string' ? event.data : JSON.stringify(event.data),
        });
        es.close();
        clearTimeout(timer);
        resolve();
      });
      // Broadcast peer-joined after the EventSource has connected
      es.addEventListener('open', () => {
        setTimeout(() => {
          syncService.broadcastPeerJoined(lobbyId, 'user-B', 'User B');
        }, 200);
      });
      es.onerror = () => {
        es.close();
        clearTimeout(timer);
        resolve();
      };
    });

    await dataReceived;

    expect(namedEvents.length, 'Expected a peer-joined event').toBeGreaterThanOrEqual(1);
    const peerEvent = namedEvents[0]!;
    expect(peerEvent.type).toBe('peer-joined');

    const payload = JSON.parse(peerEvent.data);
    expect(payload).toHaveProperty('userId', 'user-B');
  });
});

function makeTextShape(shapeId: string, text: string): DistillerToolCall {
  return {
    name: 'create_shape',
    args: {
      intent: `E2E SSE contract test — ${shapeId}`,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      shape: {
        _type: 'text',
        shapeId,
        text,
        color: 'violet',
        fill: 'none',
        note: '',
      } as any,
    },
  } as DistillerToolCall;
}
