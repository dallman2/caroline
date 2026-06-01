import { Response } from 'express';
import { logger, TranscriptionEvent } from '@caroline/shared';

export type SseEvent =
  | { event: 'utterance'; data: TranscriptionEvent }
  | { event: 'history'; data: unknown[] }
  | { event: 'revoked'; data: string };

export class SseService {
  private clients: Map<string, Set<Response>> = new Map(); // lobbyId -> Set of Responses

  constructor() {}

  addClient(lobbyId: string, res: Response) {
    if (!this.clients.has(lobbyId)) {
      this.clients.set(lobbyId, new Set());
    }
    
    const lobbyClients = this.clients.get(lobbyId)!;
    lobbyClients.add(res);

    logger.info(`SSE client connected to lobby ${lobbyId}`, { extra: { lobbyId, clientCount: lobbyClients.size } });

    res.on('close', () => {
      lobbyClients.delete(res);
      if (lobbyClients.size === 0) {
        this.clients.delete(lobbyId);
      }
      logger.info(`SSE client disconnected from lobby ${lobbyId}`, { extra: { lobbyId, clientCount: lobbyClients.size } });
    });
  }

  /**
   * Replays historical messages to a specific client.
   */
  replayHistory(res: Response, history: unknown[]) {
    const payload = `event: history\ndata: ${JSON.stringify(history)}\n\n`;
    res.write(payload);
  }

  broadcast(lobbyId: string, event: string, data: unknown) {
    const lobbyClients = this.clients.get(lobbyId);
    if (!lobbyClients) return;

    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    
    for (const client of lobbyClients) {
      client.write(payload);
    }
  }

  broadcastUtterance(lobbyId: string, utterance: TranscriptionEvent) {
    this.broadcast(lobbyId, 'utterance', utterance);
  }
}
