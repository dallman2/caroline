import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, useLocation } from 'react-router-dom';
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
import { AgentDebugPanel } from '../components/agent/AgentDebugPanel';
import { FloatingPanel, DockContextProvider } from '../components/ui/FloatingPanel';
import { useAudioDeviceContext } from '../contexts/AudioDeviceContext';
import type { Editor } from 'tldraw';
import 'tldraw/tldraw.css';

export const LobbyView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const lobbyName = (location.state as { name?: string })?.name || 'Untitled';
  const { user } = useAuth();
  const { setColorMode } = useTheme();
  const { selectedVideoDeviceId, videoDevices, setSelectedVideoDeviceId } = useAudioDeviceContext();
  const lobbyId = id || 'default';
  const [distillerActions, setDistillerActions] = useState<Array<{ id: string; type: string; description: string; timestamp: number; patchId: string }>>([]);
  const handleDistillerAction = useCallback((action: { id: string; type: string; description: string; timestamp: number; patchId: string }) => {
    setDistillerActions(prev => [...prev.slice(-499), action]);
  }, []);
  const { store, status, automergeRecords, syncService } = useLobbyStore(lobbyId, handleDistillerAction);
  useAmbientIngress(lobbyId);

  const userId = user?.id || 'unknown';
  const isDebug = searchParams.get('debug') === '1';
  const [editor, setEditor] = useState<Editor | null>(null);
  const [snipMode, setSnipMode] = useState(false);

  const {
    transcripts,
    isRecording,
    isMuted,
    isVideoOn,
    loadingStatus,
    mode,
    setMode,
    language,
    setLanguage,
    volume,
    videoStream,
    remoteParticipants,
    toggleMute,
    toggleVideo,
    setGlobalMuteState,
    replaceAudioTrack
  } = useTranscription(lobbyId, syncService, userId);

  const {
    muteStatus,
    initiateMute,
    requestUnmute,
    consent
  } = useMute(lobbyId, syncService, userId);

  const globalMuted = muteStatus.muted;
  const awaitingConsent = muteStatus.awaitingConsent;
  const isCurrentUserInitiated = muteStatus.initiatorId === userId;
  const hasCurrentUserConsented = muteStatus.consentedUserIds.includes(userId);

  const handleGlobalMute = useCallback(() => {
    if (globalMuted) {
      requestUnmute();
    } else {
      initiateMute();
    }
  }, [globalMuted, requestUnmute, initiateMute]);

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

  const automergeState = automergeRecords;
  const [distillerQueue] = useState<string[]>([]);
  const [lobbyMetrics] = useState({ connections: 0, lastSync: 0 });

  const participantNames = useMemo(() => {
    const map = new Map<string, string>();
    if (user?.id && user?.displayName) {
      map.set(user.id, user.displayName);
    }
    for (const [uid, p] of remoteParticipants) {
      if (p.displayName) map.set(uid, p.displayName);
      else if (!map.has(uid)) map.set(uid, uid.slice(0, 8));
    }
    return map;
  }, [user, remoteParticipants]);

  const participants = useMemo(() => {
    const list: Array<{
      userId: string;
      displayName: string;
      videoStream: MediaStream | null;
      isLocal: boolean;
      isAudioMuted: boolean;
    }> = [];

    // Local participant first
    if (user) {
      list.push({
        userId: user.id,
        displayName: user.displayName || 'You',
        videoStream,
        isLocal: true,
        isAudioMuted: isMuted,
      });
    }

    // Remote participants — filter out the local user's own userId.
    // Any upstream self-leak (e.g. peer-producer without self-guard,
    // undefined producer userId) should never produce a duplicate tile
    // alongside the localSelf entry above.
    for (const [uid, p] of remoteParticipants) {
      if (user && uid === user.id) continue;
      list.push({
        userId: uid,
        displayName: participantNames.get(uid) || uid.slice(0, 8),
        videoStream: p.videoStream,
        isLocal: false,
        isAudioMuted: false,
      });
    }

    return list;
  }, [user, videoStream, isMuted, remoteParticipants, participantNames]);

  const toggleSnip = useCallback(() => {
    setSnipMode((prev) => !prev);
  }, []);

  const getPanelStates = useCallback(() => {
    return [
      { title: `Participants (${participants.length})`, dockSide: 'left' as const, collapsed: false, visible: true },
      { title: 'Transcript', dockSide: 'right' as const, collapsed: false, visible: true },
    ];
  }, [participants.length]);

  const handleInitiateGlobalMute = useCallback(() => initiateMute() as Promise<unknown>, [initiateMute]);
  const handleRequestUnmute = useCallback(() => requestUnmute() as Promise<unknown>, [requestUnmute]);
  const handleConsent = useCallback(() => consent() as Promise<unknown>, [consent]);
  const handleSetMode = useCallback((m: string) => setMode(m as 'per-mic' | 'shared-mic'), [setMode]);
  const handleSetLanguage = useCallback((lang: string) => setLanguage(lang), [setLanguage]);
  const handleSetColorMode = useCallback((m: string) => setColorMode(m as 'dark-whiteboard' | 'light-whiteboard' | 'dark-blackboard' | 'light-blackboard'), [setColorMode]);
  const handleToggleSnip = useCallback(() => { toggleSnip(); return !snipMode; }, [toggleSnip, snipMode]);
  const handleToggleVideo = useCallback(() => { toggleVideo(); return !isVideoOn; }, [toggleVideo, isVideoOn]);
  const getDistillerActions = useCallback(() => distillerActions, [distillerActions]);
  const getAutomergeState = useCallback(() => automergeState, [automergeState]);
  const getDistillerQueue = useCallback(() => distillerQueue, [distillerQueue]);
  const getLobbyMetrics = useCallback(() => lobbyMetrics, [lobbyMetrics]);

  useWebMCPTools({
    lobbyId,
    store,
    muteStatus,
    isAudioMuted: isMuted,
    transcripts,
    onToggleMute: toggleMute,
    onInitiateGlobalMute: handleInitiateGlobalMute,
    onRequestUnmute: handleRequestUnmute,
    onConsent: handleConsent,
    onSetMode: handleSetMode,
    onSetLanguage: handleSetLanguage,
    onSetColorMode: handleSetColorMode,
    onToggleSnip: handleToggleSnip,
    onToggleVideo: handleToggleVideo,
    panelStates: getPanelStates,
    distillerActions: getDistillerActions,
    editor,
    automergeState: getAutomergeState,
    distillerQueue: getDistillerQueue,
    lobbyMetrics: getLobbyMetrics,
    isDebug,
    videoState: useCallback(() => ({
      localCameraActive: videoStream !== null,
      remotePeers: Array.from(remoteParticipants.entries()).map(([uid, p]) => ({
        userId: uid,
        hasVideoTrack: p.videoStream !== null,
      })),
    }), [videoStream, remoteParticipants]),
    onReplaceAudioTrack: replaceAudioTrack,
    lobbyName,
    participantCount: participants.length,
  });

  if (status === 'loading') {
    return (
      <div className="h-screen flex items-center justify-center bg-bg">
        <div className="font-mono text-sm tracking-widest uppercase opacity-50">
          LOADING WHITEBOARD...
        </div>
      </div>
    );
  }

  return (
    <DockContextProvider>
      <div className="h-screen flex flex-col overflow-hidden">
        <Header currentPage={id?.split('-')[0] ? `Board: ${id.split('-')[0]}` : undefined} />
        <div className="relative flex-1 overflow-hidden">
          <CanvasArea store={store} lobbyId={lobbyId} snipMode={snipMode} onToggleSnip={toggleSnip} onEditorMount={setEditor} />
        </div>
        {isDebug && (
          <AgentDebugPanel
            automergeState={automergeState}
            distillerQueue={distillerQueue}
            lobbyMetrics={lobbyMetrics}
          />
        )}
      </div>
      <FloatingPanel
        title={`Participants (${participants.length})`}
        defaultDockSide="left"
        panelName="participants"
      >
        <ParticipantsSidebar
          participants={participants}
          globalMuted={globalMuted}
          isMuted={isMuted}
          onToggleMute={toggleMute}
          isGloballyMuted={globalMuted}
          onToggleGlobalMute={handleGlobalMute}
          volume={volume}
          language={language}
          onLanguageChange={setLanguage}
          isMuteLoading={loadingStatus?.status === 'initializing'}
          isRecording={isRecording}
          isVideoOn={isVideoOn}
          onToggleVideo={toggleVideo}
          cameraDeviceId={selectedVideoDeviceId}
          availableCameras={videoDevices}
          onCameraChange={setSelectedVideoDeviceId}
        />
      </FloatingPanel>
      <FloatingPanel
        title="Transcript"
        defaultDockSide="right"
      >
        <TranscriptSidebar
          transcripts={transcripts}
          loadingStatus={loadingStatus}
          mode={mode}
          onModeToggle={() => setMode(mode === 'per-mic' ? 'shared-mic' : 'per-mic')}
          userId={user?.id}
          participantNames={participantNames}
          globalMuteStatus={{
            muted: globalMuted,
            awaitingConsent,
            initiatorId: muteStatus.initiatorId,
            consentedCount: muteStatus.consentedUserIds.length,
            pendingCount: muteStatus.pendingUserIds.length,
            isCurrentUserInitiated,
            hasCurrentUserConsented,
            onRequestUnmute: requestUnmute,
            onConsent: consent,
          }}
        />
      </FloatingPanel>
    </DockContextProvider>
  );
};
