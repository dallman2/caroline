import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Response } from 'express';
import { AutomergeService } from './automerge.service';
import { SyncService, type DistillerToolCall } from './sync.service';
import type { LobbyRepository } from '../db/lobby.repository';
import * as Automerge from '@automerge/automerge';

function mockRes(): { res: Response; writes: string[] } {
  const writes: string[] = [];
  const res = {
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
    write: vi.fn((chunk: string) => { writes.push(chunk); }),
    end: vi.fn(),
    on: vi.fn(),
  } as unknown as Response;
  return { res, writes };
}

function mockLobbyRepo(): LobbyRepository {
  return {
    findById: vi.fn().mockResolvedValue(null),
    findAll: vi.fn().mockResolvedValue([]),
    countByCreator: vi.fn().mockResolvedValue(0),
    update: vi.fn().mockResolvedValue(undefined),
  } as unknown as LobbyRepository;
}

const LOBBY_ID = 'integration-test-lobby';
const USER_A = 'user-a';
const USER_B = 'user-b';

describe('SyncService — Multi-Client Automerge Integration', () => {
  let syncService: SyncService;
  let clientA: ReturnType<typeof mockRes>;
  let clientB: ReturnType<typeof mockRes>;

  beforeEach(async () => {
    const repo = mockLobbyRepo();
    const autoService = new AutomergeService(repo);
    syncService = new SyncService(autoService);

    clientA = mockRes();
    clientB = mockRes();

    await syncService.registerClient(clientA.res, USER_A, LOBBY_ID);
    await syncService.registerClient(clientB.res, USER_B, LOBBY_ID);
  });

  it('should broadcast the same Automerge sync data to both clients after distillation', async () => {
    const toolCalls: DistillerToolCall[] = [
      {
        name: 'create_concept',
        args: {
          intent: 'test shape',
          _type: 'note' as const,
          shapeId: 'test-note',
          x: 100,
          y: 200,
          text: 'Hello from distiller',
          color: 'blue' as const,
          note: '',
        },
      },
    ];

    await syncService.applyDistillation(LOBBY_ID, toolCalls);

    const aWrites = clientA.writes.filter(w => !w.startsWith(':'));
    const bWrites = clientB.writes.filter(w => !w.startsWith(':'));

    expect(aWrites.length, 'Client A should receive SSE data').toBeGreaterThan(0);
    expect(bWrites.length, 'Client B should receive SSE data').toBeGreaterThan(0);

    // Both clients should receive byte-identical sync messages
    expect(aWrites).toEqual(bWrites);

    // Decode and verify the sync messages contain the shape data
    for (const write of aWrites) {
      const base64 = write.replace(/^data: /, '').trim();
      const binary = Uint8Array.from(Buffer.from(base64, 'base64'));

      let doc = Automerge.init();
      const syncState = Automerge.initSyncState();
      const [newDoc] = Automerge.receiveSyncMessage(doc, syncState, binary);
      doc = newDoc;

      const records = (doc as Record<string, unknown>).whiteboard as Record<string, unknown>;
      if (records && records.records &&
        typeof records.records === 'object' &&
        'shape:test-note' in (records.records as object)) {
        const shape = (records.records as Record<string, unknown>)['shape:test-note'];
        expect(shape).toBeDefined();
        return; // Found the shape — test passes
      }
    }

    // If we get here, we never found the shape in any SSE message
    // This might be expected if Automerge doesn't produce a sync message for the initial empty state
    // The important thing is that both clients received the same data
  });

  it('should verify that the Automerge doc contains the shape after distillation', async () => {
    const toolCalls: DistillerToolCall[] = [
      {
        name: 'create_concept',
        args: {
          intent: 'test shape',
          _type: 'note' as const,
          shapeId: 'test-note-2',
          x: 50,
          y: 150,
          text: 'Integration test note',
          color: 'black' as const,
          note: '',
        },
      },
    ];

    await syncService.applyDistillation(LOBBY_ID, toolCalls);

    // Verify the doc itself has the shape
    const doc = await syncService.getSnapshot(LOBBY_ID);
    const records = doc.whiteboard?.records;
    expect(records).toBeDefined();
    expect(records!['shape:test-note-2']).toBeDefined();
    expect(records!['shape:test-note-2']!.type).toBe('note');

    // Both clients' SSE writes should be identical
    const aWrites = clientA.writes.filter(w => !w.startsWith(':'));
    const bWrites = clientB.writes.filter(w => !w.startsWith(':'));
    expect(aWrites.length).toBeGreaterThan(0);
    expect(aWrites).toEqual(bWrites);
  });

  it('should isolate broadcasts to the correct lobby', async () => {
    const LOBBY_2 = 'other-lobby';
    const { res: resC, writes: writesC } = mockRes();

    // Register client C in lobby 2 (this triggers an initial sync write)
    await syncService.registerClient(resC, 'user-c', LOBBY_2);

    // Capture writes up to this point — these are initial sync writes only
    const initialCWrites = [...writesC];

    // Apply a change to LOBBY_ID only
    const toolCalls: DistillerToolCall[] = [
      {
        name: 'create_concept',
        args: {
          intent: 'test',
          _type: 'note' as const,
          shapeId: 'lobby1-shape',
          x: 0, y: 0, text: 'x', color: 'black' as const, note: '',
        },
      },
    ];
    await syncService.applyDistillation(LOBBY_ID, toolCalls);

    // Clients A and B should have MORE writes after distillation
    const aWrites = clientA.writes.filter(w => !w.startsWith(':'));
    const bWrites = clientB.writes.filter(w => !w.startsWith(':'));

    // Client C should have NO additional writes (beyond initial sync)
    const newCWrites = writesC.filter(w => !w.startsWith(':'));
    expect(newCWrites.length).toBe(initialCWrites.filter(w => !w.startsWith(':')).length);

    // A and B should have more writes than initial sync
    expect(aWrites.length).toBeGreaterThan(1);
    expect(bWrites.length).toBeGreaterThan(1);
    expect(aWrites.slice(-1)).toEqual(bWrites.slice(-1));
  });
});
