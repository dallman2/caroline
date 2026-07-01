/* eslint-disable no-restricted-syntax */
/* eslint-disable react-refresh/only-export-components */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const AUDIO_STORAGE_KEY = 'caroline:selectedDeviceId';
const VIDEO_STORAGE_KEY = 'caroline:selectedVideoDeviceId';

interface AudioDeviceContextValue {
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  setSelectedDeviceId: (id: string) => void;
  videoDevices: MediaDeviceInfo[];
  selectedVideoDeviceId: string;
  setSelectedVideoDeviceId: (id: string) => void;
  isEnumerating: boolean;
}

const AudioDeviceContext = createContext<AudioDeviceContextValue | null>(null);

export function AudioDeviceProvider({ children }: { children: React.ReactNode }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceIdState] = useState<string>('');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoDeviceId, setSelectedVideoDeviceIdState] = useState<string>('');
  const [isEnumerating, setIsEnumerating] = useState(navigator.mediaDevices != null);

  const setSelectedDeviceId = useCallback((id: string) => {
    setSelectedDeviceIdState(id);
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, id);
    } catch { /* ignore */ }
  }, []);

  const setSelectedVideoDeviceId = useCallback((id: string) => {
    setSelectedVideoDeviceIdState(id);
    try {
      localStorage.setItem(VIDEO_STORAGE_KEY, id);
    } catch { /* ignore */ }
  }, []);

  const enumerate = useCallback(async () => {
    // MediaDevices API unavailable in insecure contexts (non-HTTPS, non-localhost)
    if (!navigator.mediaDevices) return;
    try {
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = allDevices.filter(d => d.kind === 'audioinput' && d.deviceId);
      const videoInputs = allDevices.filter(d => d.kind === 'videoinput' && d.deviceId);
      setDevices(audioInputs);
      setVideoDevices(videoInputs);

      const savedAudio = localStorage.getItem(AUDIO_STORAGE_KEY);
      const stillExistsAudio = savedAudio && audioInputs.some(d => d.deviceId === savedAudio);
      if (stillExistsAudio) {
        setSelectedDeviceIdState(savedAudio);
      } else if (savedAudio && audioInputs.length > 0) {
        // harness path: match by label substring (e.g. "BlackHole 16ch")
        const matchByLabel = audioInputs.find(d =>
          typeof d.label === 'string' &&
          (d.label === savedAudio ||
           d.label.includes(savedAudio) ||
           savedAudio.includes(d.label))
        );
        if (matchByLabel) {
          setSelectedDeviceIdState(matchByLabel.deviceId);
        } else {
          const first = audioInputs[0];
          if (first) setSelectedDeviceIdState(first.deviceId);
        }
      } else if (audioInputs.length > 0) {
        const first = audioInputs[0];
        if (first) setSelectedDeviceIdState(first.deviceId);
      }

      const savedVideo = localStorage.getItem(VIDEO_STORAGE_KEY);
      const stillExistsVideo = savedVideo && videoInputs.some(d => d.deviceId === savedVideo);
      if (stillExistsVideo) {
        setSelectedVideoDeviceIdState(savedVideo);
      } else if (videoInputs.length > 0) {
        const first = videoInputs[0];
        if (first) setSelectedVideoDeviceIdState(first.deviceId);
      }
    } catch (e) {
      console.error('Failed to enumerate devices', e);
    } finally {
      setIsEnumerating(false);
    }
  }, []);

  useEffect(() => {
    // MediaDevices API unavailable in insecure contexts (non-HTTPS, non-localhost)
    if (!navigator.mediaDevices) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    void enumerate();

    const handler = () => void enumerate();
    navigator.mediaDevices.addEventListener('devicechange', handler);
    return () => navigator.mediaDevices.removeEventListener('devicechange', handler);
  }, [enumerate]);

  return (
    <AudioDeviceContext.Provider value={{
      devices,
      selectedDeviceId,
      setSelectedDeviceId,
      videoDevices,
      selectedVideoDeviceId,
      setSelectedVideoDeviceId,
      isEnumerating
    }}>
      {children}
    </AudioDeviceContext.Provider>
  );
}

export function useAudioDeviceContext(): AudioDeviceContextValue {
  const ctx = useContext(AudioDeviceContext);
  if (!ctx) throw new Error('useAudioDeviceContext must be used within AudioDeviceProvider');
  return ctx;
}
