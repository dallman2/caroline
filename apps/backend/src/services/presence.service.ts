import { SseService } from './sse.service';
import { logger } from '@caroline/shared';

interface ParticipantEntry {
  userId: string;
  displayName?: string;
  transportIds: Set<string>;
}

interface ProducerOwner {
  userId: string;
  lobbyId: string;
  kind: string;
}

export class PresenceService {
  private lobbyParticipants: Map<string, Map<string, ParticipantEntry>> = new Map();
  private transportUsers: Map<string, { userId: string; lobbyId: string }> = new Map();
  private producerOwners: Map<string, ProducerOwner> = new Map();

  constructor(private sseService: SseService) {}

  // ─── SSE-lifetime hooks (single source of truth for join/leave broadcasting) ───

  registerClient(userId: string, lobbyId: string, displayName?: string): void {
    if (!this.lobbyParticipants.has(lobbyId)) {
      this.lobbyParticipants.set(lobbyId, new Map());
    }
    const lobby = this.lobbyParticipants.get(lobbyId)!;

    let entry = lobby.get(userId);
    if (!entry) {
      entry = { userId, displayName, transportIds: new Set() };
      lobby.set(userId, entry);
      logger.info('Participant joined lobby (SSE connect)', { extra: { lobbyId, userId, displayName } });
      this.sseService.broadcastPeerJoined(lobbyId, userId, displayName, userId);
    }
  }

  removeClient(userId: string, lobbyId: string): void {
    const lobby = this.lobbyParticipants.get(lobbyId);
    if (!lobby) return;

    const entry = lobby.get(userId);
    if (!entry) return;

    // Remove only if SSE disconnected AND no transports remain
    if (entry.transportIds.size === 0) {
      lobby.delete(userId);
      logger.info('Participant left lobby (SSE disconnect)', { extra: { lobbyId, userId } });
      this.sseService.broadcastPeerLeft(lobbyId, userId, userId);
    }
  }

  // ─── Transport lifecycle hooks (tracking only — no join/leave broadcasts) ───

  registerTransport(lobbyId: string, userId: string, transportId: string, displayName?: string): void {
    if (!this.lobbyParticipants.has(lobbyId)) {
      this.lobbyParticipants.set(lobbyId, new Map());
    }
    const lobby = this.lobbyParticipants.get(lobbyId)!;

    let entry = lobby.get(userId);
    if (!entry) {
      entry = { userId, displayName, transportIds: new Set() };
      lobby.set(userId, entry);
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

    if (entry.transportIds.size === 0) {
      lobby.delete(info.userId);
      logger.info('Participant left lobby (last transport closed)', { extra: { lobbyId: info.lobbyId, userId: info.userId } });
      this.sseService.broadcastPeerLeft(info.lobbyId, info.userId, info.userId);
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

  snapshotForLobby(lobbyId: string): Array<{ userId: string; displayName?: string }> {
    const lobby = this.lobbyParticipants.get(lobbyId);
    if (!lobby) return [];
    return Array.from(lobby.values()).map(e => ({ userId: e.userId, displayName: e.displayName }));
  }

  /**
   * Returns existing producer info for a lobby — used to seed late-joiners
   * so they can consume pre-existing producers without relying solely on
   * the consumeExistingProducers REST fallback.
   */
  getExistingProducers(lobbyId: string): Array<{ producerId: string; kind: string; userId: string }> {
    const results: Array<{ producerId: string; kind: string; userId: string }> = [];
    for (const [producerId, owner] of this.producerOwners) {
      if (owner.lobbyId === lobbyId) {
        results.push({ producerId, kind: owner.kind, userId: owner.userId });
      }
    }
    return results;
  }
}
