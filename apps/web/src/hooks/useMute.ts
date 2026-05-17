import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '../services/api.client';

interface MuteStatus {
  muted: boolean;
  awaitingConsent: boolean;
  initiatorId: string;
  consentedUserIds: string[];
  pendingUserIds: string[];
}

export function useMute(lobbyId: string, userId: string = 'unknown') {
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

  // Listen for SSE mute events via the existing SSE connection on the window
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;

    const token = localStorage.getItem('caroline_token');
    const url = `/api/v1/transcript/${lobbyId}/stream${token ? `?token=${token}` : ''}`;
    const es = new EventSource(url);

    es.addEventListener('lobby:mute-requested', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        setMuteStatus(prev => ({
          ...prev,
          muted: true,
          awaitingConsent: false,
          initiatorId: data.initiatorId,
          pendingUserIds: [],
          consentedUserIds: [],
        }));
      } catch { /* ignore */ }
    });

    es.addEventListener('lobby:unmute-requested', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        setMuteStatus(prev => ({
          ...prev,
          awaitingConsent: true,
          pendingUserIds: data.pendingUserIds,
          consentedUserIds: [],
        }));
      } catch { /* ignore */ }
    });

    es.addEventListener('lobby:consent-update', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        setMuteStatus(prev => ({
          ...prev,
          consentedUserIds: data.consentedUserIds,
          pendingUserIds: data.pendingUserIds,
        }));
      } catch { /* ignore */ }
    });

    es.addEventListener('lobby:unmuted', () => {
      setMuteStatus({
        muted: false,
        awaitingConsent: false,
        initiatorId: '',
        consentedUserIds: [],
        pendingUserIds: [],
      });
    });

    return () => {
      es.close();
    };
  }, [lobbyId]);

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
