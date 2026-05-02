import React, { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useLobbyStore } from '../hooks/tldraw/useLobbyStore';
import { useAmbientIngress } from '../hooks/useAmbientIngress';
import { useTranscription } from '../hooks/useTranscription';
import { useAuth } from '../hooks/useAuth';
import { Header } from '../components/Header';
import { ParticipantsSidebar } from '../components/lobby/ParticipantsSidebar';
import { CanvasArea } from '../components/lobby/CanvasArea';
import { TranscriptSidebar } from '../components/lobby/TranscriptSidebar';
import styles from './LobbyView.module.css';
import 'tldraw/tldraw.css';

export const LobbyView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const lobbyId = id || 'default';
  const { store, status } = useLobbyStore(lobbyId);
  const { sendAmbient } = useAmbientIngress(lobbyId);
  const { 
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
  } = useTranscription(lobbyId, user?.id);

  useEffect(() => {
    async function startCapture() {
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        sendAmbient('telemetry', { mediaStatus: 'audio-connected' });
      } catch (e) {
        console.warn('Media capture failed or denied', e);
        sendAmbient('telemetry', { mediaStatus: 'denied' });
      }
    }

    startCapture();
  }, [lobbyId, sendAmbient]);

  if (status === 'loading') {
    return (
      <div className={styles.loading}>
        <div className={styles.loadingText}>
          INITIALIZING_WHITEBOARD_ASSETS...
        </div>
      </div>
    );
  }

  return (
    <div className={styles.layout}>
      <Header boardId={id?.split('-')[0]} />
      <div className={styles.shell}>
        <ParticipantsSidebar user={user} />
        
        <CanvasArea store={store} lobbyId={lobbyId} />

        <TranscriptSidebar 
          transcripts={transcripts}
          isRecording={isRecording}
          loadingStatus={loadingStatus}
          mode={mode}
          onModeToggle={() => setMode(mode === 'per-mic' ? 'shared-mic' : 'per-mic')}
          language={language}
          onLanguageChange={setLanguage}
          devices={devices}
          selectedDeviceId={selectedDeviceId}
          onDeviceChange={setSelectedDeviceId}
          volume={volume}
          onStartRecording={startRecording}
          onStopRecording={stopRecording}
          userId={user?.id}
        />
      </div>
    </div>
  );
};
