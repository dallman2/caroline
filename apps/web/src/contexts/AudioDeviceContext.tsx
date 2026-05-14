/* eslint-disable react-refresh/only-export-components */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const STORAGE_KEY = 'caroline:selectedDeviceId';

interface AudioDeviceContextValue {
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  setSelectedDeviceId: (id: string) => void;
  isEnumerating: boolean;
}

const AudioDeviceContext = createContext<AudioDeviceContextValue | null>(null);

export function AudioDeviceProvider({ children }: { children: React.ReactNode }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceIdState] = useState<string>('');
  const [isEnumerating, setIsEnumerating] = useState(true);

  const setSelectedDeviceId = useCallback((id: string) => {
    setSelectedDeviceIdState(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch { /* ignore quota errors */ }
  }, []);

  const enumerate = useCallback(async () => {
    try {
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = allDevices.filter(d => d.kind === 'audioinput' && d.deviceId);
      setDevices(audioInputs);

      const saved = localStorage.getItem(STORAGE_KEY);
      const stillExists = saved && audioInputs.some(d => d.deviceId === saved);

      if (stillExists) {
        setSelectedDeviceIdState(saved);
      } else if (audioInputs.length > 0) {
        const first = audioInputs[0];
        if (first) setSelectedDeviceIdState(first.deviceId);
      }
    } catch (e) {
      console.error('Failed to enumerate audio devices', e);
    } finally {
      setIsEnumerating(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void enumerate();

    const handler = () => void enumerate();
    navigator.mediaDevices.addEventListener('devicechange', handler);
    return () => navigator.mediaDevices.removeEventListener('devicechange', handler);
  }, [enumerate]);

  return (
    <AudioDeviceContext.Provider value={{ devices, selectedDeviceId, setSelectedDeviceId, isEnumerating }}>
      {children}
    </AudioDeviceContext.Provider>
  );
}

export function useAudioDeviceContext(): AudioDeviceContextValue {
  const ctx = useContext(AudioDeviceContext);
  if (!ctx) throw new Error('useAudioDeviceContext must be used within AudioDeviceProvider');
  return ctx;
}
