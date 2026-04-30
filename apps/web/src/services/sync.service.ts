import * as Automerge from '@automerge/automerge';
import axios from 'axios';
import type { WhiteboardDoc } from '@caroline/shared';
import { AuthService } from './auth.service';

export type SyncCallback = (doc: Automerge.Doc<WhiteboardDoc>) => void;

export class AutomergeSyncService {
  private doc: Automerge.Doc<WhiteboardDoc>;
  private syncState: Automerge.SyncState;
  private eventSource: EventSource | null = null;
  private callbacks: Set<SyncCallback> = new Set();
  private lobbyId: string;

  constructor(lobbyId: string) {
    this.lobbyId = lobbyId;
    this.doc = Automerge.init();
    this.syncState = Automerge.initSyncState();
  }

  /**
   * Starts the sync loop by connecting to the backend SSE stream.
   */
  connect() {
    const token = AuthService.getToken();
    if (!token) {
      console.error('No auth token found for sync connection');
      return;
    }

    const url = `/api/v1/sync/lobby/${this.lobbyId}/connect?token=${token}`;
    this.eventSource = new EventSource(url);

    this.eventSource.onmessage = (event) => {
      if (event.data === ': heartbeat') return;
      
      try {
        const binary = new Uint8Array(
          atob(event.data)
            .split('')
            .map((c) => c.charCodeAt(0))
        );
        this.receiveSyncMessage(binary);
      } catch (e) {
        console.error('Failed to process sync message', e);
      }
    };

    this.eventSource.onerror = (e) => {
      console.error('Sync SSE connection error', e);
      this.eventSource?.close();
      // Simple retry logic
      setTimeout(() => this.connect(), 5000);
    };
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
  change(fn: (doc: WhiteboardDoc) => void) {
    this.doc = Automerge.change(this.doc, fn);
    this.notify();
    this.maybeSendSyncMessage();
  }

  /**
   * Checks if a sync message needs to be sent to the server.
   */
  private async maybeSendSyncMessage() {
    const [newSyncState, syncMessage] = Automerge.generateSyncMessage(
      this.doc,
      this.syncState
    );

    this.syncState = newSyncState;

    if (syncMessage) {
      const base64 = btoa(String.fromCharCode(...syncMessage));
      const token = AuthService.getToken();

      try {
        await axios.post(
          `/api/v1/sync/lobby/${this.lobbyId}/sync`,
          { message: base64 },
          { headers: { Authorization: `Bearer ${token}` } }
        );
      } catch (e) {
        console.error('Failed to send sync message', e);
      }
    }
  }

  getDoc() {
    return this.doc;
  }
}
