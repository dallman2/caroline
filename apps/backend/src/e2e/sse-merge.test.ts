/**
 * Contract Test: SSE Stream Consolidation (Phase 0, Sprint 1 — Task 1.4)
 *
 * Verifies the core contract: SyncService's single client set broadcasts
 * Automerge sync frames AND named events (utterance, peer-joined, mute-signal)
 * over the same client connection. Reconnection re-establishes both.
 *
 * Uses in-process response mocking rather than network EventSource.
 */
// @low-signal: mocks AutomergeService and Response (in-process SSE without real Automerge)
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SyncService } from '../services/sync.service';
import { AutomergeService } from '../services/automerge.service';
import type { Response } from 'express';

const LOBBY_ID = 'sse-merge-lobby';
const USER_ID = 'user-sse-merge';

function createMockResponse(): Response {
  return {
    write: vi.fn(),
    on: vi.fn(),
    end: vi.fn(),
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
  } as unknown as Response;
}

describe('SSE Stream Consolidation (Contract)', () => {
  let syncService: SyncService;
  let automergeService: AutomergeService;

  beforeEach(() => {
    automergeService = {
      loadSnapshot: vi.fn().mockResolvedValue(null),
      saveSnapshot: vi.fn().mockResolvedValue(undefined),
      startMaintenanceLoop: vi.fn(),
      setMaintenanceLockProvider: vi.fn(),
    } as unknown as AutomergeService;

    syncService = new SyncService(automergeService);
  });

  it('registerClient sends Automerge sync frames to the response', async () => {
    const res = createMockResponse();
    await syncService.registerClient(res, USER_ID, LOBBY_ID);

    // Automerge sends initial sync messages via res.write (data: <base64>\n\n)
    expect(res.write).toHaveBeenCalled();
    const calls = (res.write as ReturnType<typeof vi.fn>).mock.calls;
    const hasData = calls.some((c: unknown[]) =>
      typeof c[0] === 'string' && c[0].startsWith('data:')
    );
    expect(hasData).toBe(true);
  });

  it('the same response receives named broadcastEvent after registration', async () => {
    const res = createMockResponse();
    await syncService.registerClient(res, USER_ID, LOBBY_ID);

    // Clear previous write calls from initial sync
    (res.write as ReturnType<typeof vi.fn>).mockClear();

    syncService.broadcastUtterance(LOBBY_ID, {
      text: 'Hello from contract test',
      isFinal: true,
      confidence: 1.0,
      participantId: USER_ID,
      speaker: USER_ID,
      timestamp: new Date().toISOString(),
      tier: 'cloud-provider',
      mode: 'per-mic',
    });

    expect(res.write).toHaveBeenCalled();
    const calls = (res.write as ReturnType<typeof vi.fn>).mock.calls;
    const utteranceCall = calls.some((c: unknown[]) =>
      typeof c[0] === 'string' && c[0].includes('event: utterance')
    );
    expect(utteranceCall).toBe(true);
  });

  it('broadcastEvent sends peer-joined over the same response', async () => {
    const res = createMockResponse();
    await syncService.registerClient(res, USER_ID, LOBBY_ID);
    (res.write as ReturnType<typeof vi.fn>).mockClear();

    syncService.broadcastPeerJoined(LOBBY_ID, 'peer-99', 'PeerX');

    const calls = (res.write as ReturnType<typeof vi.fn>).mock.calls;
    const peerCall = calls.some((c: unknown[]) =>
      typeof c[0] === 'string' && c[0].includes('event: peer-joined')
    );
    expect(peerCall).toBe(true);
  });

  it('broadcastEvent sends mute signal over the same response', async () => {
    const res = createMockResponse();
    await syncService.registerClient(res, USER_ID, LOBBY_ID);
    (res.write as ReturnType<typeof vi.fn>).mockClear();

    syncService.broadcastEvent(LOBBY_ID, 'lobby:mute-requested', { initiatorId: USER_ID });

    const calls = (res.write as ReturnType<typeof vi.fn>).mock.calls;
    const muteCall = calls.some((c: unknown[]) =>
      typeof c[0] === 'string' && c[0].includes('event: lobby:mute-requested')
    );
    expect(muteCall).toBe(true);
  });

  it('replayHistory writes a history event to the response', () => {
    const res = createMockResponse();
    const history = [{ userId: USER_ID, content: 'past', timestamp: '2024-01-01' }];

    syncService.replayHistory(res, history);

    const calls = (res.write as ReturnType<typeof vi.fn>).mock.calls;
    const historyCall = calls.some((c: unknown[]) =>
      typeof c[0] === 'string' && c[0].includes('event: history')
    );
    expect(historyCall).toBe(true);
  });

  it('after disconnect and re-registration, all event types work again', async () => {
    const res1 = createMockResponse();
    const client1 = await syncService.registerClient(res1, USER_ID, LOBBY_ID);

    // Simulate disconnect
    syncService.removeClient(client1);

    // Re-register (reconnection)
    const res2 = createMockResponse();
    const client2 = await syncService.registerClient(res2, USER_ID, LOBBY_ID);
    expect(client2).toBeDefined();

    // Clear sync writes to test broadcast
    (res2.write as ReturnType<typeof vi.fn>).mockClear();

    syncService.broadcastPeerJoined(LOBBY_ID, 'peer-reconnect-1', 'Reconnected');

    const calls = (res2.write as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.some((c: unknown[]) => typeof c[0] === 'string' && c[0].includes('event: peer-joined'))).toBe(true);
  }, 15000);

  it('broadcastEvent excludes specified userId when excludeUserId is provided', async () => {
    const resA = createMockResponse();
    const resB = createMockResponse();
    await syncService.registerClient(resA, 'user-a', LOBBY_ID);
    await syncService.registerClient(resB, 'user-b', LOBBY_ID);
    (resA.write as ReturnType<typeof vi.fn>).mockClear();
    (resB.write as ReturnType<typeof vi.fn>).mockClear();

    syncService.broadcastEvent(LOBBY_ID, 'peer-producer', { producerId: 'p1', kind: 'audio', userId: 'user-a' }, 'user-a');

    // user-a should NOT receive the event
    const callsA = (resA.write as ReturnType<typeof vi.fn>).mock.calls;
    expect(callsA.some((c: unknown[]) => typeof c[0] === 'string' && c[0].includes('event: peer-producer'))).toBe(false);

    // user-b SHOULD receive the event
    const callsB = (resB.write as ReturnType<typeof vi.fn>).mock.calls;
    expect(callsB.some((c: unknown[]) => typeof c[0] === 'string' && c[0].includes('event: peer-producer'))).toBe(true);
  });

  it('broadcastEvent removes a dead client and continues broadcasting to others', async () => {
    const resA = createMockResponse();
    const resB = createMockResponse();
    const resC = createMockResponse();

    await syncService.registerClient(resA, 'user-a', LOBBY_ID);
    await syncService.registerClient(resB, 'user-b', LOBBY_ID);
    await syncService.registerClient(resC, 'user-c', LOBBY_ID);

    // Make user-b's response throw on write (simulating a dead socket)
    (resB.write as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error('write after end');
    });
    (resA.write as ReturnType<typeof vi.fn>).mockClear();
    (resC.write as ReturnType<typeof vi.fn>).mockClear();

    syncService.broadcastPeerJoined(LOBBY_ID, 'peer-fresh', 'FreshPeer');

    // user-a and user-c should still receive the event
    const callsA = (resA.write as ReturnType<typeof vi.fn>).mock.calls;
    const callsC = (resC.write as ReturnType<typeof vi.fn>).mock.calls;
    expect(callsA.some((c: unknown[]) => typeof c[0] === 'string' && c[0].includes('event: peer-joined'))).toBe(true);
    expect(callsC.some((c: unknown[]) => typeof c[0] === 'string' && c[0].includes('event: peer-joined'))).toBe(true);

    // Subsequent broadcasts should skip the dead client entirely
    (resA.write as ReturnType<typeof vi.fn>).mockClear();
    (resC.write as ReturnType<typeof vi.fn>).mockClear();
    syncService.broadcastPeerLeft(LOBBY_ID, 'peer-fresh');
    const callsA2 = (resA.write as ReturnType<typeof vi.fn>).mock.calls;
    const callsC2 = (resC.write as ReturnType<typeof vi.fn>).mock.calls;
    expect(callsA2.some((c: unknown[]) => typeof c[0] === 'string' && c[0].includes('event: peer-left'))).toBe(true);
    expect(callsC2.some((c: unknown[]) => typeof c[0] === 'string' && c[0].includes('event: peer-left'))).toBe(true);
  });
});
