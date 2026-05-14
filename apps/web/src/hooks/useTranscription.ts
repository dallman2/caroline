import { useEffect, useMemo, useRef, useState } from 'react';
import { TranscriptionService, type TranscriptionEvent, type DiarizationMode } from '../services/transcription/TranscriptionService';
import { useAudioDeviceContext } from '../contexts/AudioDeviceContext';

/**
 * Hook to use the transcription service in a component.
 */
export function useTranscription(lobbyId: string, userId: string = 'unknown') {
  const { selectedDeviceId } = useAudioDeviceContext();
  const [transcripts, setTranscripts] = useState<TranscriptionEvent[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [mode, setModeState] = useState<DiarizationMode>('per-mic');
  const [language, setLanguageState] = useState('en');
  const [volume, setVolume] = useState(0);
  const [loadingStatus, setLoadingStatus] = useState<{ status: string; message: string; progress?: number } | null>(null);

  const service = useMemo(() => {
    const s = new TranscriptionService(lobbyId);
    s.setUserId(userId);
    s.setMode(mode);
    s.setLanguage(language);
    return s;
  }, [lobbyId, userId, mode]);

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

    return () => {
      unsubscribeTranscript();
      unsubscribeStatus();
      unsubscribeVolume();
      service.stop();
    };
  }, [service]);

  const startRecording = async () => {
    setLoadingStatus({ status: 'initializing', message: 'Starting transcription...' });
    await service.start(selectedDeviceId);
  };

  const stopRecording = () => {
    // When stopping, mark the last interim as final
    setTranscripts(prev => {
      const last = prev[prev.length - 1];
      if (last && !last.isFinal) {
        return [...prev.slice(0, -1), { ...last, isFinal: true }];
      }
      return prev;
    });
    service.stop();
    setIsRecording(false);
    setLoadingStatus(null);
    setVolume(0);
  };

  // Auto-start transcription when the lobby mounts — no button click needed
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current) return;
    autoStarted.current = true;
    startRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    transcripts,
    isRecording,
    loadingStatus,
    mode,
    setMode,
    language,
    setLanguage,
    volume,
    startRecording,
    stopRecording
  };
}
