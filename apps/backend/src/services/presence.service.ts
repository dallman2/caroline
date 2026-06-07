import { SseService } from './sse.service';
import { logger } from '@caroline/shared';

interface ParticipantEntry {
  userId: string;
  displayName?: string;
  transportIds: Set<string>;
}

export class PresenceService {
  private lobbyParticipants: Map<string, Map<string, ParticipantEntry>> = new Map(); // lobbyId -> userId -> entry
  private transportUsers: Map<string, { userId: string; lobbyId: string }> = new Map(); // transportId -> user info
  private producerOwners: Map<string, { userId: string; lobbyId: string; kind: string }> = new Map(); // producerId -> owner

  constructor(private sseService: SseService) {}

  registerTransport(lobbyId: string, userId: string, transportId: string, displayName?: string): void {
    if (!this.lobbyParticipants.has(lobbyId)) {
      this.lobbyParticipants.set(lobbyId, new Map());
    }
    const lobby = this.lobbyParticipants.get(lobbyId)!;

    let entry = lobby.get(userId);
    if (!entry) {
      entry = { userId, displayName, transportIds: new Set() };
      lobby.set(userId, entry);
      // First transport for this user in this lobby — they just joined
      logger.info('Participant joined lobby', { extra: { lobbyId, userId, displayName } });
      this.sseService.broadcastPeerJoined(lobbyId, userId, displayName);
    }
    entry.transportIds.add(transportId);
    this.transportUsers.set(transportId, { userId, lobbyId });
  }

  removeTransport(transportId: string): void {
    const info = this.transportUsers.get(transportId);
    if (!info) return;

    this.transportUsers.delete(transportId);

    const lobby = this.lobbyParticipants.get(info.lobbyId);
    if (!lobby) return;

    const entry = lobby.get(info.userId);
    if (!entry) return;

    entry.transportIds.delete(transportId);

    // If participant has no more transports in this lobby, they've disconnected
    if (entry.transportIds.size === 0) {
      lobby.delete(info.userId);
      logger.info('Participant left lobby', { extra: { lobbyId: info.lobbyId, userId: info.userId } });
      this.sseService.broadcastPeerLeft(info.lobbyId, info.userId);
    }
  }

  registerProducer(producerId: string, userId: string, lobbyId: string, kind: string): void {
    this.producerOwners.set(producerId, { userId, lobbyId, kind });
    logger.info('Producer registered', { extra: { producerId, userId, lobbyId, kind } });
    this.sseService.broadcastPeerProducer(lobbyId, producerId, kind, userId, userId);
  }

  unregisterProducer(producerId: string): void {
    const owner = this.producerOwners.get(producerId);
    if (!owner) return;

    this.producerOwners.delete(producerId);
    logger.info('Producer unregistered', { extra: { producerId, userId: owner.userId, lobbyId: owner.lobbyId } });
    this.sseService.broadcastPeerProducerClosed(owner.lobbyId, producerId, owner.userId);
  }

  getParticipantCount(lobbyId: string): number {
    const lobby = this.lobbyParticipants.get(lobbyId);
    return lobby ? lobby.size : 0;
  }

  getParticipants(lobbyId: string): string[] {
    const lobby = this.lobbyParticipants.get(lobbyId);
    return lobby ? Array.from(lobby.keys()) : [];
  }
}
