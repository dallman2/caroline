/* eslint-disable no-restricted-syntax */
import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '../services/api.client';

interface SseEventSource {
  onEvent(eventName: string, handler: (data: unknown) => void): () => void;
}

interface MuteStatus {
  muted: boolean;
  awaitingConsent: boolean;
  initiatorId: string;
  consentedUserIds: string[];
  pendingUserIds: string[];
}

export function useMute(lobbyId: string, syncService: SseEventSource, userId: string = 'unknown') {
  const [muteStatus, setMuteStatus] = useState<MuteStatus>({
    muted: false,
    awaitingConsent: false,
    initiatorId: '',
    consentedUserIds: [],
    pendingUserIds: [],
  });
  const fetchedRef = useRef(false);

  const fetchStatus = useCallback(async () => {
    try {
      const data = await apiClient('/api/v1/lobby/:id/mute/status', {
        method: 'GET',
        params: { id: lobbyId }
      });
      setMuteStatus(data);
    } catch {
      // ignore fetch errors
    }
  }, [lobbyId]);

  useEffect(() => {
    if (!fetchedRef.current) {
      fetchedRef.current = true;
      void fetchStatus();
    }
  }, [fetchStatus]);

  // Subscribe to mute events on the shared sync SSE stream
  useEffect(() => {
    const unsubMuteRequested = syncService.onEvent('lobby:mute-requested', (data) => {
      const d = data as { initiatorId: string };
      setMuteStatus(prev => ({
        ...prev,
        muted: true,
        awaitingConsent: false,
        initiatorId: d.initiatorId,
        pendingUserIds: [],
        consentedUserIds: [],
      }));
    });

    const unsubUnmuteRequested = syncService.onEvent('lobby:unmute-requested', (data) => {
      const d = data as { requesterId: string; pendingUserIds: string[] };
      setMuteStatus(prev => ({
        ...prev,
        awaitingConsent: true,
        pendingUserIds: d.pendingUserIds,
        consentedUserIds: [],
      }));
    });

    const unsubConsentUpdate = syncService.onEvent('lobby:consent-update', (data) => {
      const d = data as { consentedUserIds: string[]; pendingUserIds: string[] };
      setMuteStatus(prev => ({
        ...prev,
        consentedUserIds: d.consentedUserIds,
        pendingUserIds: d.pendingUserIds,
      }));
    });

    const unsubUnmuted = syncService.onEvent('lobby:unmuted', () => {
      setMuteStatus({
        muted: false,
        awaitingConsent: false,
        initiatorId: '',
        consentedUserIds: [],
        pendingUserIds: [],
      });
    });

    return () => {
      unsubMuteRequested();
      unsubUnmuteRequested();
      unsubConsentUpdate();
      unsubUnmuted();
    };
  }, [lobbyId, syncService]);

  const initiateMute = useCallback(async () => {
    try {
      const result = await apiClient('/api/v1/lobby/:id/mute', {
        method: 'POST',
        params: { id: lobbyId },
        body: {}
      });
      setMuteStatus(prev => ({
        ...prev,
        muted: true,
        awaitingConsent: false,
        initiatorId: userId,
      }));
      return result;
    } catch (err) {
      console.error('Failed to initiate mute', err);
      return null;
    }
  }, [lobbyId, userId]);

  const requestUnmute = useCallback(async () => {
    try {
      const result = await apiClient('/api/v1/lobby/:id/unmute', {
        method: 'POST',
        params: { id: lobbyId },
        body: { action: 'request' }
      });
      setMuteStatus(prev => ({
        ...prev,
        awaitingConsent: true,
        consentedUserIds: result.consented,
        pendingUserIds: result.remaining,
      }));
      return result;
    } catch (err) {
      console.error('Failed to request unmute', err);
      return null;
    }
  }, [lobbyId]);

  const consent = useCallback(async () => {
    try {
      const result = await apiClient('/api/v1/lobby/:id/unmute', {
        method: 'POST',
        params: { id: lobbyId },
        body: { action: 'consent' }
      });
      setMuteStatus(prev => ({
        ...prev,
        consentedUserIds: result.consented,
        pendingUserIds: result.remaining,
      }));
      return result;
    } catch (err) {
      console.error('Failed to consent', err);
      return null;
    }
  }, [lobbyId]);

  return {
    muteStatus,
    initiateMute,
    requestUnmute,
    consent,
  };
}
