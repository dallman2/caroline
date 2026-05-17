import React, { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useLobbyStore } from '../hooks/tldraw/useLobbyStore';
import { useAmbientIngress } from '../hooks/useAmbientIngress';
import { useTranscription } from '../hooks/useTranscription';
import { useMute } from '../hooks/useMute';
import { useAuth } from '../hooks/useAuth';
import { Header } from '../components/Header';
import { ParticipantsSidebar } from '../components/lobby/ParticipantsSidebar';
import { CanvasArea } from '../components/lobby/CanvasArea';
import { TranscriptSidebar } from '../components/lobby/TranscriptSidebar';
import { GlobalMuteBanner } from '../components/lobby/GlobalMuteBanner';
import styles from './LobbyView.module.css';
import 'tldraw/tldraw.css';

export const LobbyView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const lobbyId = id || 'default';
  const { store, status } = useLobbyStore(lobbyId);
  useAmbientIngress(lobbyId);

  const userId = user?.id || 'unknown';

  const {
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
    setGlobalMuteState
  } = useTranscription(lobbyId, userId);

  const {
    muteStatus,
    requestUnmute,
    consent
  } = useMute(lobbyId, userId);

  const globalMuted = muteStatus.muted;
  const awaitingConsent = muteStatus.awaitingConsent;
  const isCurrentUserInitiated = muteStatus.initiatorId === userId;
  const hasCurrentUserConsented = muteStatus.consentedUserIds.includes(userId);

  useEffect(() => {
    setGlobalMuteState({
      state: muteStatus.muted
        ? (muteStatus.awaitingConsent ? 'awaiting_consent' : 'muted')
        : 'idle',
      initiatorId: muteStatus.initiatorId,
      consentedUserIds: muteStatus.consentedUserIds,
      pendingUserIds: muteStatus.pendingUserIds,
    });
  }, [muteStatus, setGlobalMuteState]);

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
      <GlobalMuteBanner
        muted={globalMuted}
        awaitingConsent={awaitingConsent}
        initiatorId={muteStatus.initiatorId}
        consentedCount={muteStatus.consentedUserIds.length}
        pendingCount={muteStatus.pendingUserIds.length}
        isCurrentUserInitiated={isCurrentUserInitiated}
        hasCurrentUserConsented={hasCurrentUserConsented}
        onRequestUnmute={requestUnmute}
        onConsent={consent}
      />
      <div className={styles.shell}>
        <ParticipantsSidebar
          user={user}
          videoStream={videoStream}
          globalMuted={globalMuted}
        />

        <CanvasArea store={store} lobbyId={lobbyId} />

        <TranscriptSidebar
          transcripts={transcripts}
          isRecording={isRecording}
          isMuted={isMuted}
          globalMuted={globalMuted}
          loadingStatus={loadingStatus}
          mode={mode}
          onModeToggle={() => setMode(mode === 'per-mic' ? 'shared-mic' : 'per-mic')}
          language={language}
          onLanguageChange={setLanguage}
          volume={volume}
          onToggleMute={toggleMute}
          userId={user?.id}
        />
      </div>
    </div>
  );
};
