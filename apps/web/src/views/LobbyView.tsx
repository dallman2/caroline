import React, { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Tldraw } from 'tldraw';
import { useLobbyStore } from '../hooks/tldraw/useLobbyStore';
import { useAmbientIngress } from '../hooks/useAmbientIngress';
import { useTranscription } from '../hooks/useTranscription';
import 'tldraw/tldraw.css';

export const LobbyView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const lobbyId = id || 'default';
  const { store, status } = useLobbyStore(lobbyId);
  const { sendAmbient } = useAmbientIngress(lobbyId);
  const { transcripts, isRecording, startRecording, stopRecording } = useTranscription(lobbyId);

  useEffect(() => {
    // Media capture initialization (WebRTC placeholder)
    async function startCapture() {
      try {
        // Just request permissions for now to establish the "ingress" posture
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        Loading whiteboard...
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex' }}>
      <div style={{ flex: 1, position: 'relative' }}>
        <Tldraw 
          autoFocus 
          store={store}
          onMount={(editor) => {
            console.log(`Lobby ${id} mounted`, editor);
          }}
        />
        <div style={{
          position: 'absolute',
          top: 10,
          left: 10,
          zIndex: 1000,
          backgroundColor: 'rgba(255, 255, 255, 0.8)',
          padding: '4px 8px',
          borderRadius: '4px',
          fontSize: '12px',
          pointerEvents: 'none',
          fontFamily: 'sans-serif'
        }}>
          Lobby: {id}
        </div>

        <button
          onClick={isRecording ? stopRecording : startRecording}
          style={{
            position: 'absolute',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1000,
            padding: '10px 20px',
            borderRadius: '20px',
            border: 'none',
            backgroundColor: isRecording ? '#ff4444' : '#44ff44',
            color: 'white',
            fontWeight: 'bold',
            cursor: 'pointer',
            boxShadow: '0 2px 10px rgba(0,0,0,0.2)'
          }}
        >
          {isRecording ? 'Stop Scribe' : 'Start Scribe'}
        </button>
      </div>

      <div style={{ 
        width: '300px', 
        borderLeft: '1px solid #ddd', 
        display: 'flex', 
        flexDirection: 'column',
        backgroundColor: '#f9f9f9',
        zIndex: 100
      }}>
        <div style={{ padding: '10px', borderBottom: '1px solid #ddd', fontWeight: 'bold' }}>
          Live Transcript
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
          {transcripts.map((t, i) => (
            <div key={i} style={{ 
              marginBottom: '10px', 
              fontSize: '14px',
              color: t.isFinal ? '#000' : '#888',
              backgroundColor: t.isFinal ? 'white' : 'transparent',
              padding: '8px',
              borderRadius: '4px',
              border: t.isFinal ? '1px solid #eee' : 'none'
            }}>
              {t.text}
              {!t.isFinal && '...'}
            </div>
          ))}
          {transcripts.length === 0 && (
            <div style={{ color: '#aaa', fontStyle: 'italic', textAlign: 'center', marginTop: '20px' }}>
              No speech detected yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
