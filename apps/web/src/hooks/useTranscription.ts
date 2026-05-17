import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { MediaService, type TranscriptionEvent, type DiarizationMode } from '../services/MediaService';
import { useAudioDeviceContext } from '../contexts/AudioDeviceContext';
import type { MuteState } from '../services/MediaService';

export function useTranscription(lobbyId: string, userId: string = 'unknown') {
  const { selectedDeviceId, selectedVideoDeviceId } = useAudioDeviceContext();
  const [transcripts, setTranscripts] = useState<TranscriptionEvent[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [mode, setModeState] = useState<DiarizationMode>('per-mic');
  const [language, setLanguageState] = useState('en');
  const [volume, setVolume] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<{ status: string; message: string; progress?: number } | null>(null);

  const service = useMemo(() => {
    const s = new MediaService(lobbyId);
    s.setUserId(userId);
    s.setMode(mode);
    s.setLanguage(language);
    s.setSelectedVideoDeviceId(selectedVideoDeviceId);
    return s;
  }, [lobbyId, userId, mode, language, selectedVideoDeviceId]);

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
        if (lastEntry && lastEntry.speaker === event.speaker) {
          return [...prev.slice(0, -1), {
            ...lastEntry,
            text: lastEntry.text + ' ' + event.text,
            timestamp: event.timestamp,
            isFinal: event.isFinal,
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
    });

    return () => {
      unsubscribeTranscript();
      unsubscribeStatus();
      unsubscribeVolume();
      unsubscribeVideo();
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

  // Auto-start when lobby mounts
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current) return;
    autoStarted.current = true;

    setLoadingStatus({ status: 'initializing', message: 'Starting media...' });
    service.start(selectedDeviceId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    toggleMute,
    setMuted,
    setGlobalMuteState
  };
}
