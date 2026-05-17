import { logger } from '@caroline/shared';
import type { SseService } from './sse.service';

type MuteState = 'idle' | 'muted' | 'awaiting_consent';

interface LobbyMuteState {
  state: MuteState;
  initiatorId: string;
  consentedUserIds: Set<string>;
  pendingUserIds: Set<string>;
  activeUserIds: Set<string>;
  expiryTimer: ReturnType<typeof setTimeout> | null;
}

export class MuteService {
  private lobbies: Map<string, LobbyMuteState> = new Map();
  private sseService: SseService;

  constructor(sseService: SseService) {
    this.sseService = sseService;
  }

  private getOrCreateLobby(lobbyId: string): LobbyMuteState {
    if (!this.lobbies.has(lobbyId)) {
      this.lobbies.set(lobbyId, {
        state: 'idle',
        initiatorId: '',
        consentedUserIds: new Set(),
        pendingUserIds: new Set(),
        activeUserIds: new Set(),
        expiryTimer: null,
      });
    }
    return this.lobbies.get(lobbyId)!;
  }

  registerUser(lobbyId: string, userId: string): void {
    const lobby = this.getOrCreateLobby(lobbyId);
    lobby.activeUserIds.add(userId);

    if (lobby.state === 'awaiting_consent') {
      lobby.pendingUserIds.add(userId);
    }
  }

  removeUser(lobbyId: string, userId: string): void {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return;

    lobby.activeUserIds.delete(userId);
    lobby.consentedUserIds.delete(userId);
    lobby.pendingUserIds.delete(userId);

    if (lobby.activeUserIds.size === 0) {
      this.clearLobby(lobbyId);
      return;
    }

    if (lobby.state === 'awaiting_consent') {
      this.evaluateConsent(lobbyId);
    }
  }

  private clearLobby(lobbyId: string): void {
    const lobby = this.lobbies.get(lobbyId);
    if (lobby?.expiryTimer) {
      clearTimeout(lobby.expiryTimer);
    }
    this.lobbies.delete(lobbyId);
  }

  getState(lobbyId: string): {
    muted: boolean;
    awaitingConsent: boolean;
    initiatorId: string;
    consentedUserIds: string[];
    pendingUserIds: string[];
  } | null {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return null;

    return {
      muted: lobby.state !== 'idle',
      awaitingConsent: lobby.state === 'awaiting_consent',
      initiatorId: lobby.initiatorId,
      consentedUserIds: [...lobby.consentedUserIds],
      pendingUserIds: [...lobby.pendingUserIds],
    };
  }

  initiateMute(lobbyId: string, userId: string): { status: string; initiator: string } {
    const lobby = this.getOrCreateLobby(lobbyId);

    if (lobby.state !== 'idle') {
      return { status: lobby.state, initiator: lobby.initiatorId };
    }

    lobby.state = 'muted';
    lobby.initiatorId = userId;

    logger.info('Global mute initiated', { lobbyId, userId });

    this.sseService.broadcast(lobbyId, 'lobby:mute-requested', {
      initiatorId: userId,
    });

    return { status: 'muted', initiator: userId };
  }

  requestUnmute(lobbyId: string, userId: string): {
    status: string;
    consented: string[];
    remaining: string[];
  } {
    const lobby = this.lobbies.get(lobbyId);

    if (!lobby || lobby.state !== 'muted') {
      return { status: lobby?.state ?? 'idle', consented: [], remaining: [] };
    }

    lobby.state = 'awaiting_consent';
    lobby.consentedUserIds.clear();
    lobby.pendingUserIds = new Set(
      [...lobby.activeUserIds].filter((id) => id !== userId)
    );

    logger.info('Unmute requested', { lobbyId, userId, pendingCount: lobby.pendingUserIds.size });

    this.sseService.broadcast(lobbyId, 'lobby:unmute-requested', {
      requesterId: userId,
      pendingUserIds: [...lobby.pendingUserIds],
    });

    this.startExpiryTimer(lobbyId);

    return {
      status: 'awaiting_consent',
      consented: [],
      remaining: [...lobby.pendingUserIds],
    };
  }

  registerConsent(lobbyId: string, userId: string): {
    status: string;
    consented: string[];
    remaining: string[];
  } {
    const lobby = this.lobbies.get(lobbyId);

    if (!lobby || lobby.state !== 'awaiting_consent') {
      return {
        status: lobby?.state ?? 'idle',
        consented: [...(lobby?.consentedUserIds ?? [])],
        remaining: [...(lobby?.pendingUserIds ?? [])],
      };
    }

    if (!lobby.pendingUserIds.has(userId)) {
      return {
        status: 'awaiting_consent',
        consented: [...lobby.consentedUserIds],
        remaining: [...lobby.pendingUserIds],
      };
    }

    lobby.pendingUserIds.delete(userId);
    lobby.consentedUserIds.add(userId);

    logger.info('User consented to unmute', {
      lobbyId,
      userId,
      consented: lobby.consentedUserIds.size,
      pending: lobby.pendingUserIds.size,
    });

    this.sseService.broadcast(lobbyId, 'lobby:consent-update', {
      consentedUserIds: [...lobby.consentedUserIds],
      pendingUserIds: [...lobby.pendingUserIds],
    });

    this.evaluateConsent(lobbyId);

    return {
      status: lobby.state,
      consented: [...lobby.consentedUserIds],
      remaining: [...lobby.pendingUserIds],
    };
  }

  private evaluateConsent(lobbyId: string): void {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby || lobby.state !== 'awaiting_consent') return;

    for (const uid of lobby.pendingUserIds) {
      if (!lobby.activeUserIds.has(uid)) {
        lobby.pendingUserIds.delete(uid);
      }
    }

    if (lobby.pendingUserIds.size === 0) {
      this.unmute(lobbyId);
    }
  }

  private unmute(lobbyId: string): void {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return;

    lobby.state = 'idle';
    lobby.initiatorId = '';
    lobby.consentedUserIds.clear();
    lobby.pendingUserIds.clear();

    if (lobby.expiryTimer) {
      clearTimeout(lobby.expiryTimer);
      lobby.expiryTimer = null;
    }

    logger.info('Lobby unmuted', { lobbyId });

    this.sseService.broadcast(lobbyId, 'lobby:unmuted', {});
  }

  private startExpiryTimer(lobbyId: string): void {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return;

    if (lobby.expiryTimer) {
      clearTimeout(lobby.expiryTimer);
    }

    lobby.expiryTimer = setTimeout(() => {
      const l = this.lobbies.get(lobbyId);
      if (!l || l.state !== 'awaiting_consent') return;

      logger.info('Consent expiry timer fired', { lobbyId, pending: l.pendingUserIds.size });

      for (const uid of l.pendingUserIds) {
        if (!l.activeUserIds.has(uid)) {
          l.pendingUserIds.delete(uid);
        }
      }

      this.evaluateConsent(lobbyId);
    }, 30000);
  }
}
