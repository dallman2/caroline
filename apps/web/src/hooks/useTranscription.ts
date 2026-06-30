import { useEffect, useMemo, useState, useCallback } from 'react';
import { MediaService, type TranscriptionEvent, type DiarizationMode } from '../services/MediaService';
import { useAudioDeviceContext } from '../contexts/AudioDeviceContext';
import type { MuteState } from '../services/MediaService';
import type { ParticipantView } from '@caroline/shared';

interface SseEventSource {
  onEvent(eventName: string, handler: (data: unknown) => void): () => void;
}

export function useTranscription(lobbyId: string, syncService: SseEventSource, userId: string = 'unknown') {
  const { selectedDeviceId, selectedVideoDeviceId } = useAudioDeviceContext();
  const [transcripts, setTranscripts] = useState<TranscriptionEvent[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [mode, setModeState] = useState<DiarizationMode>('per-mic');
  const [language, setLanguageState] = useState('en');
  const [volume, setVolume] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [isVideoOn, setIsVideoOn] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<{ status: string; message: string; progress?: number } | null>(null);
  const [participants, setParticipants] = useState<ParticipantView[]>([]);

  const service = useMemo(() => {
    const s = new MediaService(lobbyId, syncService);
    s.setUserId(userId);
    s.setMode(mode);
    s.setLanguage(language);
    s.setSelectedVideoDeviceId(selectedVideoDeviceId);
    return s;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyId, userId]);

  // Sync mode and language to the service without recreating it
  useEffect(() => {
    service.setMode(mode);
  }, [service, mode]);

  useEffect(() => {
    service.setLanguage(language);
  }, [service, language]);

  const setMode = (newMode: DiarizationMode) => {
    setModeState(newMode);
    service.setMode(newMode);
  };

  const setLanguage = (lang: string) => {
    setLanguageState(lang);
    service.setLanguage(lang);
  };

  useEffect(() => {
    const unsubscribeTranscript = service.onTranscript((event) => {
      setTranscripts((prev) => {
        const lastEntry = prev[prev.length - 1];
        // Coalesce ONLY non-final (partial) updates from the same speaker
        // and participantId — never merge two final entries regardless of
        // speaker. A final utterance always starts a new transcript entry.
        if (
          lastEntry &&
          !lastEntry.isFinal &&
          !event.isFinal &&
          lastEntry.speaker === event.speaker &&
          lastEntry.participantId === event.participantId
        ) {
          return [...prev.slice(0, -1), {
            ...lastEntry,
            text: lastEntry.text + ' ' + event.text,
            timestamp: event.timestamp,
            isFinal: false,
          }];
        }
        return [...prev, event].slice(-50);
      });
    });

    const unsubscribeStatus = service.onStatus((status, message, progress) => {
      setLoadingStatus({ status, message, progress });
      if (status === 'ready') {
        setIsRecording(true);
      } else if (status === 'error') {
        setIsRecording(false);
      }
    });

    const unsubscribeVolume = service.onVolume((v) => {
      setVolume(v);
    });

    const unsubscribeVideo = service.onVideoStream((stream) => {
      setVideoStream(stream);
      setIsVideoOn(stream !== null);
    });

    const unsubscribeRemoteVideo = service.onRemoteVideoTrack((track, remoteUserId) => {
      const stream = new MediaStream([track]);
      setParticipants((prev) =>
        prev.map((p) => (p.userId === remoteUserId ? { ...p, videoStream: stream } : p)),
      );
    });

    const unsubscribeRemoteAudio = service.onRemoteAudioTrack((track, remoteUserId) => {
      // Audio track delivery — no participant view mutation needed;
      // hasAudio is already set by MediaService via remoteParticipantMap.
      void track;
      void remoteUserId;
    });

    // Sprint 6: subscribe to the single-source-of-truth ParticipantView[]
    const unsubParticipantsChanged = service.onParticipantsChanged((pvs) => {
      setParticipants(pvs);
    });

    return () => {
      unsubscribeTranscript();
      unsubscribeStatus();
      unsubscribeVolume();
      unsubscribeVideo();
      unsubscribeRemoteVideo();
      unsubscribeRemoteAudio();
      unsubParticipantsChanged();
      service.stop();
    };
  }, [service]);

  const toggleMute = useCallback(() => {
    const nowMuted = service.toggleMute();
    setIsMuted(nowMuted);
  }, [service]);

  const setMuted = useCallback((muted: boolean) => {
    service.setMuted(muted);
    setIsMuted(muted);
  }, [service]);

  const setGlobalMuteState = useCallback((state: MuteState) => {
    service.setGlobalMuteState(state);
  }, [service]);

  const replaceAudioTrack = useCallback(async (track: MediaStreamTrack | null): Promise<boolean> => {
    return await service.replaceAudioTrack(track);
  }, [service]);

  const toggleVideo = useCallback(() => {
    if (service.isVideoActive) {
      service.stopVideo();
    } else {
      service.startVideo().catch(() => {});
    }
  }, [service]);

  // Auto-start when service instance mounts, restart on service change.
  // Guard: do NOT start with 'unknown' userId — prevents transcript attribution
  // and video producer misidentification before auth resolves.
  useEffect(() => {
    if (userId === 'unknown') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadingStatus({ status: 'initializing', message: 'Starting media...' });
    service.start(selectedDeviceId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, userId]);

  return {
    transcripts,
    isRecording,
    isMuted,
    loadingStatus,
    mode,
    setMode,
    language,
    setLanguage,
    volume,
    videoStream,
    isVideoOn,
    participants,
    // Backward compat: Map<string, { userId, displayName, videoStream, audioTrack }>
    // Derived from participants array for transitional consumers (LobbyView pre-Sprint 6)
    remoteParticipants: new Map(
      participants.map((p) => [p.userId, {
        userId: p.userId,
        displayName: p.displayName,
        videoStream: p.videoStream,
        audioTrack: null,
      }]),
    ),
    toggleMute,
    toggleVideo,
    setMuted,
    setGlobalMuteState,
    replaceAudioTrack
  };
}
