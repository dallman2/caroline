import { Response } from 'express';
import { logger, TranscriptionEvent } from '@caroline/shared';
import type { SseEvent } from '@caroline/shared';
import type { SyncService } from './sync.service';

export type { SseEvent };

export class SseService {
  constructor(private syncService: SyncService) {}

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  addClient(lobbyId: string, res: Response, userId?: string) {
    logger.warn('SseService.addClient is deprecated — clients register through SyncService', { lobbyId });
  }

  replayHistory(res: Response, history: unknown[]) {
    this.syncService.replayHistory(res, history);
  }

  broadcast(lobbyId: string, event: string, data: unknown, excludeUserId?: string) {
    this.syncService.broadcastEvent(lobbyId, event, data, excludeUserId);
  }

  broadcastUtterance(lobbyId: string, utterance: TranscriptionEvent) {
    this.syncService.broadcastUtterance(lobbyId, utterance);
  }

  broadcastPeerJoined(lobbyId: string, userId: string, displayName?: string, excludeUserId?: string) {
    this.syncService.broadcastPeerJoined(lobbyId, userId, displayName, excludeUserId);
  }

  broadcastPeerLeft(lobbyId: string, userId: string, excludeUserId?: string) {
    this.syncService.broadcastPeerLeft(lobbyId, userId, excludeUserId);
  }

  broadcastPeerProducer(lobbyId: string, producerId: string, kind: string, userId: string, excludeUserId?: string) {
    this.syncService.broadcastPeerProducer(lobbyId, producerId, kind, userId, excludeUserId);
  }

  broadcastPeerProducerClosed(lobbyId: string, producerId: string, userId: string) {
    this.syncService.broadcastPeerProducerClosed(lobbyId, producerId, userId);
  }

  broadcastWebrtcRenegotiate(lobbyId: string, correlation_id: string) {
    this.syncService.broadcastWebrtcRenegotiate(lobbyId, correlation_id);
  }

  broadcastPresenceSnapshot(lobbyId: string, participants: Array<{ userId: string; displayName?: string }>) {
    this.syncService.broadcastPresenceSnapshot(lobbyId, participants);
  }
}
