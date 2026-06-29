import * as Automerge from '@automerge/automerge';
import type { LobbyDoc } from '@caroline/shared';
import { logger } from '@caroline/shared';
import { AuthService } from './auth.service';
import { apiClient } from './api.client';

export type SyncCallback = (doc: Automerge.Doc<LobbyDoc>) => void;

type NamedEventHandler = (data: unknown) => void;

export class AutomergeSyncService {
  private doc: Automerge.Doc<LobbyDoc>;
  private syncState: Automerge.SyncState;
  private eventSource: EventSource | null = null;
  private callbacks: Set<SyncCallback> = new Set();
  private lobbyId: string;
  private namedEventHandlers: Map<string, Set<NamedEventHandler>> = new Map();

  constructor(lobbyId: string) {
    this.lobbyId = lobbyId;
    this.doc = Automerge.init();
    this.syncState = Automerge.initSyncState();
  }

  /**
   * Registers a handler for a named SSE event. Handlers survive reconnects
   * (they are re-wired to the new EventSource on reconnection).
   *
   * IMPORTANT: the Set is never deleted from namedEventHandlers on unsubscribe
   * (even when empty). This ensures that the wireNamedEventHandlers batch
   * listener closure still holds the same Set reference after a late-registered
   * handler is added (e.g. when MediaService is recreated on userId transition).
   * If the Set were deleted and re-created, the batch listener would hold a
   * reference to the old (empty) Set and miss the new handler.
   * Returns an unsubscribe function.
   */
  onEvent(eventName: string, handler: NamedEventHandler): () => void {
    if (!this.namedEventHandlers.has(eventName)) {
      this.namedEventHandlers.set(eventName, new Set());
    }
    this.namedEventHandlers.get(eventName)!.add(handler);

    return () => {
      const handlers = this.namedEventHandlers.get(eventName);
      if (handlers) {
        handlers.delete(handler);
        // Do NOT delete the Set when empty — batch listener closure
        // must keep the same reference for late-added handlers.
      }
    };
  }

  /**
   * Starts the sync loop by connecting to the backend SSE stream.
   * Retries token retrieval with exponential backoff if auth hasn't completed.
   */
  async connect(): Promise<void> {
    await this.connectWithRetry(1);
  }

  private connectWithRetry(attempt: number): Promise<void> {
    const token = AuthService.getToken();
    if (token) {
      this.establishEventSource(token);
      return Promise.resolve();
    }

    const maxAttempts = 5;
    if (attempt > maxAttempts) {
      throw new Error('Auth token unavailable after max retries for sync connection');
    }

    const delay = Math.min(1000 * Math.pow(2, attempt - 1), 16000);
    logger.warn(`No auth token for sync (attempt ${attempt}/${maxAttempts}), retrying in ${delay}ms`, { lobbyId: this.lobbyId });

    return new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          this.connectWithRetry(attempt + 1).then(resolve, reject);
        } catch (err) {
          reject(err);
        }
      }, delay);
    });
  }

  private wireNamedEventHandlers(): void {
    if (!this.eventSource) return;
    for (const [eventName, handlers] of this.namedEventHandlers) {
      this.eventSource.addEventListener(eventName, (event: MessageEvent) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(event.data);
        } catch {
          return;
        }
        for (const handler of handlers) {
          handler(parsed);
        }
      });
    }
  }

  private establishEventSource(token: string): void {
    const url = `/api/v1/sync/lobby/${this.lobbyId}/connect?token=${token}`;
    logger.info('Sync: establishing SSE connection', { lobbyId: this.lobbyId, url: url.slice(0, 80) });
    this.eventSource = new EventSource(url);

    this.wireNamedEventHandlers();

    this.eventSource.onopen = () => {
      logger.info('Sync: SSE connection opened', { lobbyId: this.lobbyId });
    };

    this.eventSource.onmessage = (event) => {
      if (!event.data || event.data.trim() === '') return;
      
      try {
        const binary = new Uint8Array(
          atob(event.data)
            .split('')
            .map((c) => c.charCodeAt(0))
        );
        const preDoc = this.doc;

        this.receiveSyncMessage(binary);

        // Diagnostic: did the doc change after receiving the sync message?
        const preRecords = (preDoc as Record<string, unknown>).whiteboard as Record<string, unknown> | undefined;
        const postRecords = (this.doc as Record<string, unknown>).whiteboard as Record<string, unknown> | undefined;
        const preCount = preRecords?.records ? Object.keys(preRecords.records as object).length : 0;
        const postCount = postRecords?.records ? Object.keys(postRecords.records as object).length : 0;
        if (postCount !== preCount) {
          logger.info('Sync: received SSE message — doc changed', {
            lobbyId: this.lobbyId,
            msgLength: binary.length,
            preRecords: preCount,
            postRecords: postCount,
          });
        } else {
          logger.debug('Sync: received SSE message — no doc change', {
            lobbyId: this.lobbyId,
            msgLength: binary.length,
            recordCount: postCount,
          });
        }
      } catch (e) {
        logger.error('Failed to process sync message', { lobbyId: this.lobbyId, error: { message: e instanceof Error ? e.message : String(e) } });
      }
    };

    this.eventSource.onerror = () => {
      logger.error('Sync SSE connection error', { lobbyId: this.lobbyId });
      this.eventSource?.close();
      this.eventSource = null;
      setTimeout(() => this.reconnect(), 5000);
    };
  }

  /**
   * Reconnects after a disconnection: fetches a full snapshot, loads it,
   * resets sync state, then reconnects the SSE stream.
   * Prevents the missed-mutation gap during the reconnect window.
   */
  private async reconnect(): Promise<void> {
    logger.info('Sync: attempting reconnection with snapshot refresh', { lobbyId: this.lobbyId });
    try {
      const token = AuthService.getToken();
      if (!token) {
        logger.warn('Sync: no auth token for reconnection, will retry connect()', { lobbyId: this.lobbyId });
        return this.connect();
      }

      const snapshotRes = await fetch(`/api/v1/lobby/${this.lobbyId}/snapshot`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (snapshotRes.ok) {
        const binary = new Uint8Array(await snapshotRes.arrayBuffer());
        const loaded = Automerge.load(binary) as Automerge.Doc<LobbyDoc>;
        this.doc = loaded;
        this.syncState = Automerge.initSyncState();
        logger.info('Sync: loaded snapshot on reconnection, reset sync state', {
          lobbyId: this.lobbyId,
          docSize: binary.length,
        });
      } else {
        logger.warn('Sync: snapshot fetch failed on reconnection, reconnecting without reset', {
          lobbyId: this.lobbyId,
          status: snapshotRes.status,
        });
      }
    } catch (err) {
      logger.error('Sync: failed to fetch snapshot on reconnection', {
        lobbyId: this.lobbyId,
        error: { message: err instanceof Error ? err.message : String(err) },
      });
    }

    // Always attempt to reconnect the SSE stream
    try {
      await this.connect();
    } catch (err) {
      logger.error('Sync: reconnection failed', {
        lobbyId: this.lobbyId,
        error: { message: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  disconnect() {
    this.eventSource?.close();
    this.eventSource = null;
  }

  subscribe(callback: SyncCallback) {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }

  private notify() {
    this.callbacks.forEach((cb) => cb(this.doc));
  }

  /**
   * Processes an incoming sync message from the server.
   */
  private receiveSyncMessage(message: Uint8Array) {
    const [newDoc, newSyncState] = Automerge.receiveSyncMessage(
      this.doc,
      this.syncState,
      message
    );

    this.doc = newDoc;
    this.syncState = newSyncState;
    
    this.notify();

    // If Automerge wants to send a reply, send it back via POST
    this.maybeSendSyncMessage();
  }

  /**
   * Applies local changes to the document and initiates a sync.
   */
  change(fn: (doc: LobbyDoc) => void) {
    this.doc = Automerge.change(this.doc, fn);
    this.notify();
    this.maybeSendSyncMessage();
  }

  /**
   * Checks if a sync message needs to be sent to the server.
   */
  private async maybeSendSyncMessage() {
    let syncState = this.syncState;
    while (true) {
      const [newSyncState, syncMessage] = Automerge.generateSyncMessage(
        this.doc,
        syncState
      );
      syncState = newSyncState;
      if (!syncMessage) break;
      const base64 = btoa(String.fromCharCode(...syncMessage));

      try {
        await apiClient('/api/v1/sync/lobby/:id/sync', {
          method: 'POST',
          params: { id: this.lobbyId },
          body: { message: base64 }
        });
      } catch (e) {
        logger.error('Failed to send sync message', { lobbyId: this.lobbyId, error: { message: e instanceof Error ? e.message : String(e) } });
      }
    }
    this.syncState = syncState;
  }

  getDoc() {
    return this.doc;
  }
}
