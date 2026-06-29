// @low-signal: mocks mediasoup (worker lifecycle logic only; real worker exercised in seam-rtp-relay.test.ts)
/**
 * Contract Test: mediasoup Worker Supervision (Phase 2, Sprint 0 — Task 1.4)
 *
 * Verifies the core contract: when a mediasoup worker dies, the supervisor
 * creates a new worker, increments mediasoup_worker_restarts_total, broadcasts
 * a webrtc:renegotiate SSE event with correlation_id, and the process does NOT exit.
 * Also verifies proactive router recreation, backpressure via whenReady,
 * and degraded-mode storm guard.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'events';
import { MediasoupSupervisor } from '../services/mediasoup-supervisor';
import type { SupervisorRestartedPayload, SupervisorDegradedPayload } from '../services/mediasoup-supervisor';
import { WebRtcService } from '../services/webrtc.service';
import { SyncService } from '../services/sync.service';
import { AutomergeService } from '../services/automerge.service';
import { mediasoupWorkerRestarts, mediasoupWorkerAlive } from '../metrics';
import type { Response } from 'express';

function emitDied(worker: unknown): void {
  (worker as EventEmitter).emit('died');
}

const { EventEmitter: MockEmitter } = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { EventEmitter } = require('events');
  return { EventEmitter };
});

vi.mock('mediasoup', () => {
  let workerId = 0;

  return {
    createWorker: vi.fn().mockImplementation(() => {
      const worker = new MockEmitter();
      worker.pid = ++workerId;
      worker.createRouter = vi.fn().mockResolvedValue({
        id: `router-${workerId}`,
        rtpCapabilities: { codecs: [] },
        createWebRtcTransport: vi.fn().mockResolvedValue({
          id: `transport-${workerId}`,
          on: vi.fn(),
          connect: vi.fn(),
          produce: vi.fn(),
          consume: vi.fn(),
          close: vi.fn(),
        }),
      });
      worker.close = vi.fn();
      worker.removeAllListeners = vi.fn();
      return worker;
    }),
    types: {},
  };
});

const LOBBY_ID = 'supervision-test-lobby';

function createMockResponse(): Response {
  return {
    write: vi.fn(),
    on: vi.fn(),
    end: vi.fn(),
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
  } as unknown as Response;
}

describe('mediasoup Worker Supervision (Contract)', () => {
  let supervisor: MediasoupSupervisor;
  let webrtcService: WebRtcService;
  let syncService: SyncService;
  let automergeService: AutomergeService;

  beforeEach(async () => {
    vi.clearAllMocks();
    mediasoupWorkerRestarts.reset();
    mediasoupWorkerAlive.reset();

    automergeService = {
      loadSnapshot: vi.fn().mockResolvedValue(null),
      saveSnapshot: vi.fn().mockResolvedValue(undefined),
      startMaintenanceLoop: vi.fn(),
      setMaintenanceLockProvider: vi.fn(),
    } as unknown as AutomergeService;

    syncService = new SyncService(automergeService);

    supervisor = new MediasoupSupervisor();
    await supervisor.init();

    webrtcService = new WebRtcService(supervisor);

    // Register a lobby router so we track affected lobby IDs on restart
    await webrtcService.getOrCreateRouter(LOBBY_ID);

    // Wire renegotiate → SSE broadcast
    webrtcService.on('renegotiate', ({ lobbyIds, correlation_id }: { lobbyIds: string[]; correlation_id: string }) => {
      for (const lobbyId of lobbyIds) {
        syncService.broadcastWebrtcRenegotiate(lobbyId, correlation_id);
      }
    });
  });

  afterEach(async () => {
    await supervisor.shutdown();
    mediasoupWorkerAlive.reset();
    mediasoupWorkerRestarts.reset();
  });

  it('creates a new worker and increments restart counter on worker death', async () => {
    const worker = supervisor.getWorker();
    expect(worker).toBeDefined();

    emitDied(worker);

    await vi.waitFor(async () => {
      const agg = await mediasoupWorkerRestarts.get();
      const val = agg.values.length > 0 ? agg.values[0]!.value : 0;
      expect(val).toBeGreaterThanOrEqual(1);
    }, { timeout: 2000 });

    const newWorker = supervisor.getWorker();
    expect(newWorker).toBeDefined();
    expect(newWorker).not.toBe(worker);

    const aliveAgg = await mediasoupWorkerAlive.get();
    const aliveVal = aliveAgg.values.length > 0 ? aliveAgg.values[0]!.value : 0;
    expect(aliveVal).toBeGreaterThanOrEqual(1);
  });

  it('emits webrtc:renegotiate SSE event with correlation_id on restart', async () => {
    const res = createMockResponse();
    const client = await syncService.registerClient(res, 'test-user', LOBBY_ID);
    vi.mocked(res.write).mockClear();

    const worker = supervisor.getWorker();
    emitDied(worker);

    await vi.waitFor(() => {
      const calls = (res.write as ReturnType<typeof vi.fn>).mock.calls;
      const renegotiateCall = calls.find((c: unknown[]) =>
        typeof c[0] === 'string' && c[0].includes('event: webrtc:renegotiate')
      );
      expect(renegotiateCall).toBeDefined();

      // Verify correlation_id is in the data payload
      const line = renegotiateCall![0] as string;
      const dataMatch = /data: (.*)/.exec(line);
      expect(dataMatch).toBeTruthy();
      const parsed = JSON.parse(dataMatch![1]!);
      expect(typeof parsed.correlation_id).toBe('string');
      expect(parsed.correlation_id.length).toBeGreaterThan(0);
    }, { timeout: 2000 });

    syncService.removeClient(client!);
  });

  it('does not call process.exit on worker death', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit was called');
    }) as never);

    const worker = supervisor.getWorker();
    emitDied(worker);

    await vi.waitFor(async () => {
      const agg = await mediasoupWorkerRestarts.get();
      const val = agg.values.length > 0 ? agg.values[0]!.value : 0;
      expect(val).toBeGreaterThanOrEqual(1);
    }, { timeout: 2000 });

    exitSpy.mockRestore();
  });

  it('enters degraded mode after exceeding restart limit', async () => {
    for (let i = 0; i < 3; i++) {
      const w = supervisor.getWorker();
      const restarted = new Promise<SupervisorRestartedPayload>((resolve) => {
        supervisor.once('restarted', (p) => resolve(p as SupervisorRestartedPayload));
      });
      emitDied(w);
      const payload = await restarted;
      expect(typeof payload.correlation_id).toBe('string');
    }

    const w4 = supervisor.getWorker();
    const degradedPromise = new Promise<SupervisorDegradedPayload>((resolve) => {
      supervisor.once('degraded', (p) => resolve(p as SupervisorDegradedPayload));
    });
    emitDied(w4);

    const payload = await degradedPromise;
    expect(typeof payload.correlation_id).toBe('string');
    expect(payload.restartCount).toBeGreaterThan(3);

    expect(supervisor.getHealth()).toBe('degraded');
    expect(() => supervisor.getWorker()).toThrow('mediasoup worker not available');
  });

  it('WebRtcService proactively recreates routers on worker restart', async () => {
    const routerBefore = await webrtcService.getOrCreateRouter(LOBBY_ID);
    expect(routerBefore).toBeDefined();

    const worker = supervisor.getWorker();
    emitDied(worker);

    await vi.waitFor(async () => {
      const agg = await mediasoupWorkerRestarts.get();
      const val = agg.values.length > 0 ? agg.values[0]!.value : 0;
      expect(val).toBeGreaterThanOrEqual(1);
    }, { timeout: 2000 });

    // Router should be proactively recreated — getOrCreateRouter returns
    // the already-existing router, not a newly created one.
    const routerAfter = await webrtcService.getOrCreateRouter(LOBBY_ID);
    expect(routerAfter).toBeDefined();
    expect(routerAfter).not.toBe(routerBefore);
  });

  it('whenReady resolves during restart backpressure', async () => {
    // Kill the worker but block restart so whenReady is pending
    const worker = supervisor.getWorker();

    // Capture the restart promise by delaying the creation
    const started = new Promise<void>((resolve) => {
      supervisor.once('restarted', () => resolve());
    });

    emitDied(worker);

    // while the restart is in progress, whenReady should await it
    await supervisor.whenReady();
    expect(supervisor.getHealth()).toBe('healthy');
    expect(supervisor.getWorker()).toBeDefined();

    await started; // ensure restart event still fires
  });
});
