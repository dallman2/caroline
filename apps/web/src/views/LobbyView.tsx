import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useLobbyStore } from '../hooks/tldraw/useLobbyStore';
import { useAmbientIngress } from '../hooks/useAmbientIngress';
import { useTranscription } from '../hooks/useTranscription';
import { useMute } from '../hooks/useMute';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { useWebMCPTools } from '../hooks/useWebMCPTools';
import { Header } from '../components/Header';
import { ParticipantsSidebar } from '../components/lobby/ParticipantsSidebar';
import { CanvasArea } from '../components/lobby/CanvasArea';
import { TranscriptSidebar } from '../components/lobby/TranscriptSidebar';
import { GlobalMuteBanner } from '../components/lobby/GlobalMuteBanner';
import { AgentDebugPanel } from '../components/agent/AgentDebugPanel';
import type { Editor } from 'tldraw';
import styles from './LobbyView.module.css';
import 'tldraw/tldraw.css';

export const LobbyView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { setColorMode } = useTheme();
  const lobbyId = id || 'default';
  const { store, status } = useLobbyStore(lobbyId);
  useAmbientIngress(lobbyId);

  const userId = user?.id || 'unknown';
  const isDebug = searchParams.get('debug') === '1';
  const [editor, setEditor] = useState<Editor | null>(null);
  const [snipMode, setSnipMode] = useState(false);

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
    initiateMute,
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

  const automergeState = useState<Record<string, unknown>>({})[0];
  const distillerQueue = useState<string[]>([])[0];
  const lobbyMetrics = useState({ connections: 0, lastSync: 0 })[0];

  const toggleSnip = useCallback(() => {
    setSnipMode((prev) => !prev);
  }, []);

  useWebMCPTools({
    lobbyId,
    store,
    muteStatus,
    isAudioMuted: isMuted,
    transcripts,
    onToggleMute: toggleMute,
    onInitiateGlobalMute: () => initiateMute() as Promise<unknown>,
    onRequestUnmute: () => requestUnmute() as Promise<unknown>,
    onConsent: () => consent() as Promise<unknown>,
    onSetMode: (m: string) => setMode(m as 'per-mic' | 'shared-mic'),
    onSetLanguage: (lang: string) => setLanguage(lang),
    onSetColorMode: (m: string) => setColorMode(m as 'dark-whiteboard' | 'light-whiteboard' | 'dark-blackboard' | 'light-blackboard'),
    onToggleSnip: () => { toggleSnip(); return !snipMode; },
    editor,
    automergeState: () => automergeState,
    distillerQueue: () => distillerQueue,
    lobbyMetrics: () => lobbyMetrics,
    isDebug,
  });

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

        <CanvasArea store={store} lobbyId={lobbyId} snipMode={snipMode} onToggleSnip={toggleSnip} onEditorMount={setEditor} />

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
      {isDebug && (
        <AgentDebugPanel
          automergeState={automergeState}
          distillerQueue={distillerQueue}
          lobbyMetrics={lobbyMetrics}
        />
      )}
    </div>
  );
};
