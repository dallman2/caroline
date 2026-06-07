import { Response } from 'express';
import { logger, TranscriptionEvent } from '@caroline/shared';

export type SseEvent =
  | { event: 'utterance'; data: TranscriptionEvent }
  | { event: 'history'; data: unknown[] }
  | { event: 'revoked'; data: string }
  | { event: 'peer-joined'; data: { userId: string; displayName?: string } }
  | { event: 'peer-left'; data: { userId: string } }
  | { event: 'peer-producer'; data: { producerId: string; kind: string; userId: string } }
  | { event: 'peer-producer-closed'; data: { producerId: string; userId: string } };

interface SseClient {
  res: Response;
  userId: string;
}

export class SseService {
  private clients: Map<string, Set<SseClient>> = new Map(); // lobbyId -> Set of SseClients

  constructor() {}

  addClient(lobbyId: string, res: Response, userId?: string) {
    if (!this.clients.has(lobbyId)) {
      this.clients.set(lobbyId, new Set());
    }
    
    const lobbyClients = this.clients.get(lobbyId)!;
    const client: SseClient = { res, userId: userId || 'unknown' };
    lobbyClients.add(client);

    logger.info(`SSE client connected to lobby ${lobbyId}`, { extra: { lobbyId, userId, clientCount: lobbyClients.size } });

    res.on('close', () => {
      lobbyClients.delete(client);
      if (lobbyClients.size === 0) {
        this.clients.delete(lobbyId);
      }
      logger.info(`SSE client disconnected from lobby ${lobbyId}`, { extra: { lobbyId, userId, clientCount: lobbyClients.size } });
    });
  }

  /**
   * Replays historical messages to a specific client.
   */
  replayHistory(res: Response, history: unknown[]) {
    const payload = `event: history\ndata: ${JSON.stringify(history)}\n\n`;
    res.write(payload);
  }

  broadcast(lobbyId: string, event: string, data: unknown, excludeUserId?: string) {
    const lobbyClients = this.clients.get(lobbyId);
    if (!lobbyClients) return;

    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    
    for (const client of lobbyClients) {
      if (excludeUserId && client.userId === excludeUserId) continue;
      client.res.write(payload);
    }
  }

  broadcastUtterance(lobbyId: string, utterance: TranscriptionEvent) {
    this.broadcast(lobbyId, 'utterance', utterance);
  }

  broadcastPeerJoined(lobbyId: string, userId: string, displayName?: string) {
    this.broadcast(lobbyId, 'peer-joined', { userId, displayName });
  }

  broadcastPeerLeft(lobbyId: string, userId: string) {
    this.broadcast(lobbyId, 'peer-left', { userId });
  }

  broadcastPeerProducer(lobbyId: string, producerId: string, kind: string, userId: string, excludeUserId?: string) {
    this.broadcast(lobbyId, 'peer-producer', { producerId, kind, userId }, excludeUserId);
  }

  broadcastPeerProducerClosed(lobbyId: string, producerId: string, userId: string) {
    this.broadcast(lobbyId, 'peer-producer-closed', { producerId, userId });
  }
}
