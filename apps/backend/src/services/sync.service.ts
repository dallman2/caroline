import { Response } from 'express';
import * as Automerge from '@automerge/automerge';
import { logger } from '@caroline/shared';

interface SSEClient {
  res: Response;
  userId: string;
  lobbyId: string;
  syncState: Automerge.SyncState;
}

export class SyncService {
  private clients: Set<SSEClient> = new Set();
  // In-memory cache of active docs to avoid DB thrashing
  private activeDocs: Map<string, Automerge.Doc<any>> = new Map();

  /**
   * Registers a new SSE connection for a client.
   */
  registerClient(res: Response, userId: string, lobbyId: string) {
    const client: SSEClient = {
      res,
      userId,
      lobbyId,
      syncState: Automerge.initSyncState(),
    };

    this.clients.add(client);
    logger.info('SSE client connected', { userId, lobbyId });

    // Initial sync
    this.sendSyncMessage(client);

    return client;
  }

  removeClient(client: SSEClient) {
    this.clients.delete(client);
    logger.info('SSE client disconnected', { 
      userId: client.userId, 
      lobbyId: client.lobbyId 
    });
  }

  /**
   * Receives a sync message from a client (via POST).
   */
  receiveUpdate(lobbyId: string, userId: string, data: Uint8Array) {
    let doc = this.activeDocs.get(lobbyId) || Automerge.init();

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

    // Broadcast the changes to other clients in the same lobby
    this.broadcast(lobbyId);
  }

  private broadcast(lobbyId: string) {
    for (const client of this.clients) {
      if (client.lobbyId === lobbyId) {
        this.sendSyncMessage(client);
      }
    }
  }

  private sendSyncMessage(client: SSEClient) {
    const doc = this.activeDocs.get(client.lobbyId) || Automerge.init();
    const [newSyncState, syncMessage] = Automerge.generateSyncMessage(
      doc,
      client.syncState
    );

    client.syncState = newSyncState;

    if (syncMessage) {
      // Standard SSE format: data: <payload>\n\n
      // Automerge messages are binary, so we base64 encode them for SSE text transport
      const base64 = Buffer.from(syncMessage).toString('base64');
      client.res.write(`data: ${base64}\n\n`);
    }
  }
}
