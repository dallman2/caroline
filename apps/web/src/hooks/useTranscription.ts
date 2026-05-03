import { useEffect, useMemo, useState } from 'react';
import { TranscriptionService, type TranscriptionEvent, type DiarizationMode } from '../services/transcription/TranscriptionService';

/**
 * Hook to use the transcription service in a component.
 */
export function useTranscription(lobbyId: string, userId: string = 'unknown') {
  const [transcripts, setTranscripts] = useState<TranscriptionEvent[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [mode, setModeState] = useState<DiarizationMode>('per-mic');
  const [language, setLanguageState] = useState('en');
  const [volume, setVolume] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [loadingStatus, setLoadingStatus] = useState<{ status: string; message: string; progress?: number } | null>(null);

  useEffect(() => {
    async function getDevices() {
      try {
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = allDevices.filter(d => d.kind === 'audioinput' && d.deviceId);
        setDevices(audioInputs);
        if (audioInputs.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(audioInputs[0].deviceId);
        }
      } catch (e) {
        console.error('Failed to list devices', e);
      }
    }
    getDevices();
  }, [selectedDeviceId]);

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
        // With rolling buffer, we always treat the latest result as an interim update
        // until we detect a significant pause or the user stops.
        // For now, let's replace the last entry if it's from the same session.
        const lastEntry = prev[prev.length - 1];
        if (lastEntry && !lastEntry.isFinal && lastEntry.speaker === event.speaker) {
          return [...prev.slice(0, -1), event];
        }
        return [...prev, event].slice(-10);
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

  return {
    transcripts,
    isRecording,
    loadingStatus,
    mode,
    setMode,
    language,
    setLanguage,
    volume,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    startRecording,
    stopRecording
  };
}
