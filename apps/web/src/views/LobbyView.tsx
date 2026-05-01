import React, { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Tldraw } from 'tldraw';
import { useLobbyStore } from '../hooks/tldraw/useLobbyStore';
import { useAmbientIngress } from '../hooks/useAmbientIngress';
import { useTranscription } from '../hooks/useTranscription';
import { useAuth } from '../hooks/useAuth';
import { Header } from '../components/Header';
import './LobbyView.css';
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
    mode,
    setMode,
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
      <div className="lobby-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="font-mono text-sm tracking-widest uppercase opacity-50">
          INITIALIZING_WHITEBOARD_ASSETS...
        </div>
      </div>
    );
  }

  return (
    <div className="lobby-layout">
      <Header boardId={id?.split('-')[0]} />
      <div className="lobby-shell">
        {/* Left Sidebar: Participants/Facility Status */}
        <aside className="sidebar-left">
          <header className="sidebar-header">
            <h3>FACILITY_STATUS</h3>
          </header>
          <div className="sidebar-content">
            <div className="participant-item active">
              <div className="status-dot"></div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '12px', fontWeight: '600' }}>{user?.displayName || 'LOCAL_USER'}</span>
                <span style={{ fontSize: '9px', fontFamily: 'var(--mono)', color: 'var(--text)' }}>ORIGIN: LOCALHOST</span>
              </div>
            </div>
            {/* Mock participants for atmospheric feel */}
            <div className="participant-item" style={{ opacity: 0.4 }}>
              <div className="status-dot" style={{ backgroundColor: 'var(--border)' }}></div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '12px', fontWeight: '600' }}>PARTICIPANT_B</span>
                <span style={{ fontSize: '9px', fontFamily: 'var(--mono)' }}>OFFLINE</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Whiteboard Area */}
        <main className="canvas-area">
          <Tldraw 
            autoFocus 
            store={store}
            hideUi
            onMount={(editor) => {
              console.log(`Lobby ${id} mounted`, editor);
            }}
          />
        </main>

        {/* Right Sidebar: Records/Transcript */}
        <aside className="sidebar-right">
          <header className="sidebar-header">
            <h3>RECORDS</h3>
            <button
              className={`mode-toggle-btn ${mode === 'shared-mic' ? 'active' : ''}`}
              onClick={() => setMode(mode === 'per-mic' ? 'shared-mic' : 'per-mic')}
            >
              {mode === 'per-mic' ? 'INDIVIDUAL' : 'GROUP_SESSION'}
            </button>
          </header>
          
          <div className="transcript-log">
            {transcripts.map((t, i) => (
              <div key={i} className="log-entry">
                <div className="log-meta">
                  <span className="log-timestamp">{new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  <span className={`log-tag ${t.speaker === user?.id ? 'user' : ''}`}>
                    [{t.speaker === user?.id ? 'SELF' : 'PEER'}]
                  </span>
                </div>
                <div className={`log-text ${!t.isFinal ? 'interim' : ''}`}>
                  {t.text}
                  {!t.isFinal && '...'}
                </div>
              </div>
            ))}
            {transcripts.length === 0 && (
              <div style={{ 
                color: 'var(--text)', 
                opacity: 0.5, 
                textAlign: 'center', 
                marginTop: '40px', 
                fontSize: '11px', 
                fontFamily: 'var(--mono)',
                letterSpacing: '1px'
              }}>
                WAITING_FOR_AUDIO_INGRESS...
              </div>
            )}
          </div>

          <div className="sidebar-footer">
            <button
              className={`btn-record-sidebar ${isRecording ? 'recording' : ''}`}
              onClick={isRecording ? stopRecording : startRecording}
            >
              {isRecording ? '● STOP_TRANSCRIPTION' : '▶ START_TRANSCRIPTION'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
