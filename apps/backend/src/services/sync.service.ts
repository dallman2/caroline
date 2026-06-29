import { Response } from 'express';
import * as Automerge from '@automerge/automerge';
import { logger, TranscriptionEvent } from '@caroline/shared';
import { applyToolCall } from '@caroline/shared/node';
import type { ToolCallArgs } from '@caroline/shared/node';
import type { LobbyDoc } from '@caroline/shared';
import { AutomergeService } from './automerge.service';
import type { PresenceService } from './presence.service';
import { validateBridgeState } from '@caroline/shared';
import { sseBroadcastLatencyMs } from '../metrics';

interface SSEClient {
  res: Response;
  userId: string;
  lobbyId: string;
  syncState: Automerge.SyncState;
  __preSyncState?: Automerge.SyncState;
}

export interface DistillerToolCall {
  name: string;
  args: ToolCallArgs;
}

export class SyncService {
  private clients: Set<SSEClient> = new Set();
  // In-memory cache of active docs to avoid DB thrashing
  private activeDocs: Map<string, Automerge.Doc<LobbyDoc>> = new Map();
  // Track dirty docs for debounced persistence
  private dirtyDocs: Set<string> = new Set();
  private persistInterval: NodeJS.Timeout;
  // Per-lobby async lock to serialize concurrent doc mutations (distiller + client sync)
  private lobbyLocks: Map<string, Promise<void>> = new Map();

  private presenceService?: PresenceService;

  constructor(private automergeService: AutomergeService) {
    // Periodically persist dirty docs to PostgreSQL
    this.persistInterval = setInterval(() => this.persistDirtyDocs(), 30000);
  }

  setPresenceService(ps: PresenceService) {
    this.presenceService = ps;
  }

  /**
   * Acquires an async lock for the given lobby, ensuring only one mutation
   * operates on the lobby's doc at a time. Returns an unlock function.
   * Prevents the read-modify-write race that would otherwise lose changes
   * between concurrent applyDistillation and receiveUpdate calls.
   */
  private async acquireLock(lobbyId: string): Promise<() => void> {
    const prev = this.lobbyLocks.get(lobbyId) || Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => { release = resolve; });
    this.lobbyLocks.set(lobbyId, prev.then(() => next));
    await prev;
    return release;
  }

  /**
   * Public method to get a document snapshot.
   */
  async getSnapshot(lobbyId: string): Promise<Automerge.Doc<LobbyDoc>> {
    return this.getDoc(lobbyId);
  }

  /**
   * Hydrates a document from the database or returns from cache.
   */
  private async getDoc(lobbyId: string): Promise<Automerge.Doc<LobbyDoc>> {
    let doc = this.activeDocs.get(lobbyId);
    if (!doc) {
      doc = await this.automergeService.loadSnapshot(lobbyId) || Automerge.init<LobbyDoc>();
      this.activeDocs.set(lobbyId, doc);
    }
    return doc;
  }

  /**
   * Registers a new SSE connection for a client.
   */
  async registerClient(res: Response, userId: string, lobbyId: string) {
    const client: SSEClient = {
      res,
      userId,
      lobbyId,
      syncState: Automerge.initSyncState(),
    };

    // Initial sync — add to client set only after sync succeeds to prevent zombies
    await this.sendSyncMessage(client);

    this.clients.add(client);
    logger.info('SSE client connected', { userId, lobbyId });

    // SSE-lifetime presence registration — fires peer-joined to other clients
    // excluding the originator (defense in depth: paired with web-side self-guard)
    if (this.presenceService) {
      this.presenceService.registerClient(userId, lobbyId);
    }

    return client;
  }

  removeClient(client: SSEClient) {
    this.clients.delete(client);
    logger.info('SSE client disconnected', {
      userId: client.userId,
      lobbyId: client.lobbyId
    });
    if (this.presenceService) {
      this.presenceService.removeClient(client.userId, client.lobbyId);
    }
  }

  /**
   * Receives a sync message from a client (via POST).
   */
  async receiveUpdate(lobbyId: string, userId: string, data: Uint8Array) {
    const unlock = await this.acquireLock(lobbyId);
    try {
    const doc = await this.getDoc(lobbyId);

    // Find the specific client's sync state to process the message
    const client = Array.from(this.clients).find(c => c.userId === userId && c.lobbyId === lobbyId);
    if (!client) {
      logger.warn('Received update for unregistered client', { userId, lobbyId });
      return;
    }

    const [newDoc, newSyncState] = Automerge.receiveSyncMessage(
      doc,
      client.syncState,
      data
    );

    client.syncState = newSyncState;
    this.activeDocs.set(lobbyId, newDoc);
    this.dirtyDocs.add(lobbyId);

    logger.debug('Received sync message', { lobbyId, userId });

    // Broadcast the changes to other clients in the same lobby
    await this.broadcast(lobbyId);
    } finally {
      unlock();
    }
  }

  private async broadcast(lobbyId: string) {
    let sent = 0;
    let failed = 0;
    for (const client of this.clients) {
      if (client.lobbyId === lobbyId) {
        try {
          await this.sendSyncMessage(client);
          sent++;
        } catch (error) {
          failed++;
          logger.warn('Broadcast failed for individual client — removing', {
            lobbyId,
            userId: client.userId,
            error: { message: error instanceof Error ? error.message : String(error) },
          });
          this.removeClient(client);
        }
      }
    }
    logger.debug('Broadcast complete', { lobbyId, sent, failed, total: this.clients.size });
  }

  private async sendSyncMessage(client: SSEClient) {
    const doc = await this.getDoc(client.lobbyId);
    let syncState = client.syncState;
    while (true) {
      const [newSyncState, syncMessage] = Automerge.generateSyncMessage(doc, syncState);
      syncState = newSyncState;
      if (!syncMessage) break;
      const base64 = Buffer.from(syncMessage).toString('base64');
      client.res.write(`data: ${base64}\n\n`);
    }
    client.syncState = syncState;

    if (client.syncState !== client.__preSyncState) {
      logger.debug('Sent sync messages to client', { 
        lobbyId: client.lobbyId, 
        userId: client.userId 
      });
    }
    client.__preSyncState = client.syncState;
  }

  /**
   * Persists all dirty documents to the database.
   */
  async persistDirtyDocs() {
    const lobbyIds = Array.from(this.dirtyDocs);
    this.dirtyDocs.clear();

    for (const lobbyId of lobbyIds) {
      const doc = this.activeDocs.get(lobbyId);
      if (doc) {
        try {
          await this.automergeService.saveSnapshot(lobbyId, doc);
          logger.debug('Persisted Automerge snapshot', { lobbyId });
        } catch (error) {
          logger.error('Failed to persist Automerge snapshot', { error: error as Error, lobbyId });
          this.dirtyDocs.add(lobbyId); // Retry later
        }
      }
    }
  }

  /**
   * Applies mutation tool calls to a document — single authority path for
   * both the distiller and WebMCP/user-initiated mutations.
   *
   * @param source 'distiller' or 'webmcp' — tagged in audit log and metrics
   */
  async applyDistillation(
    lobbyId: string,
    toolCalls: DistillerToolCall[],
    source: 'distiller' | 'webmcp' = 'distiller',
  ) {
    const { mutationsBySource } = await import('../metrics');
    const unlock = await this.acquireLock(lobbyId);
    try {
    const doc = await this.getDoc(lobbyId);

    const newDoc = Automerge.change(doc, (d) => {
      if (!d.whiteboard) {
        d.whiteboard = { records: {}, meta: { lobbyId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } };
      }
      for (const call of toolCalls) {
        applyToolCall(d.whiteboard, call.name, call.args);
      }
    });

    this.activeDocs.set(lobbyId, newDoc);
    this.dirtyDocs.add(lobbyId);

    mutationsBySource.inc({ source, lobby_id: lobbyId }, toolCalls.length);

    const records = newDoc.whiteboard?.records ?? {};
    const validation = validateBridgeState(records);
    if (!validation.valid) {
      logger.warn('Bridge validation failed after distillation', {
        lobbyId,
        source,
        errorCount: validation.errors.length,
        warningCount: validation.warnings.length,
        errors: validation.errors.map((e) => ({ shapeId: e.shapeId, code: e.code })),
      });
    } else if (validation.warnings.length > 0) {
      logger.warn('Bridge validation warnings after distillation', {
        lobbyId,
        source,
        warningCount: validation.warnings.length,
        warnings: validation.warnings.map((w) => ({ shapeId: w.shapeId, code: w.code })),
      });
    }

    logger.info('Applied distillation updates', { lobbyId, callCount: toolCalls.length, source });

    // Broadcast the changes to all clients
    await this.broadcast(lobbyId);
    } finally {
      unlock();
    }
  }

  /**
   * Shutdown helper: stops the persist interval, flushes all dirty docs.
   * Returns the count of docs flushed for logging.
   */
  async shutdown(): Promise<number> {
    clearInterval(this.persistInterval);
    const dirtyCount = this.dirtyDocs.size;
    await this.persistDirtyDocs();
    return dirtyCount;
  }

  /**
   * Acquires the per-lobby lock for maintenance operations (e.g. compactMaster).
   * Returns an unlock function. External callers must release the lock.
   */
  async acquireMaintenanceLock(lobbyId: string): Promise<() => void> {
    return this.acquireLock(lobbyId);
  }

  /**
   * Kicks a user from a lobby by closing their active SSE connections.
   */
  kickUser(lobbyId: string, userId: string) {
    for (const client of this.clients) {
      if (client.lobbyId === lobbyId && client.userId === userId) {
        client.res.write('event: revoked\ndata: Your access has been revoked\n\n');
        client.res.end();
        this.clients.delete(client);
        logger.info('Kicked user from lobby', { lobbyId, userId });
      }
    }
  }

  broadcastEvent(lobbyId: string, event: string, data: unknown, excludeUserId?: string) {
    const startTime = Date.now();
    let sent = 0;
    let failed = 0;
    for (const client of this.clients) {
      if (client.lobbyId !== lobbyId) continue;
      if (excludeUserId && client.userId === excludeUserId) continue;
      try {
        const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        client.res.write(payload);
        sent++;
      } catch (error) {
        failed++;
        logger.warn('Named event broadcast failed for individual client — removing', {
          lobbyId,
          userId: client.userId,
          event,
          error: { message: error instanceof Error ? error.message : String(error) },
        });
        this.removeClient(client);
      }
    }
    const latency = Date.now() - startTime;
    sseBroadcastLatencyMs.observe({ event }, latency);
    if (sent > 0 || failed > 0) {
      logger.debug('Named event broadcast complete', { lobbyId, event, sent, failed, latencyMs: latency });
    }
  }

  broadcastUtterance(lobbyId: string, utterance: TranscriptionEvent) {
    this.broadcastEvent(lobbyId, 'utterance', utterance);
  }

  broadcastPeerJoined(lobbyId: string, userId: string, displayName?: string, excludeUserId?: string) {
    this.broadcastEvent(lobbyId, 'peer-joined', { userId, displayName }, excludeUserId);
  }

  broadcastPeerLeft(lobbyId: string, userId: string, excludeUserId?: string) {
    this.broadcastEvent(lobbyId, 'peer-left', { userId }, excludeUserId);
  }

  broadcastPeerProducer(lobbyId: string, producerId: string, kind: string, userId: string, excludeUserId?: string) {
    this.broadcastEvent(lobbyId, 'peer-producer', { producerId, kind, userId }, excludeUserId);
  }

  broadcastPeerProducerClosed(lobbyId: string, producerId: string, userId: string) {
    this.broadcastEvent(lobbyId, 'peer-producer-closed', { producerId, userId });
  }

  broadcastPresenceSnapshot(lobbyId: string, participants: Array<{ userId: string; displayName?: string }>) {
    this.broadcastEvent(lobbyId, 'presence-snapshot', { participants });
  }

  broadcastWebrtcRenegotiate(lobbyId: string, correlation_id: string) {
    this.broadcastEvent(lobbyId, 'webrtc:renegotiate', { correlation_id });
  }

  replayHistory(res: Response, history: unknown[]) {
    const payload = `event: history\ndata: ${JSON.stringify(history)}\n\n`;
    res.write(payload);
  }
}
