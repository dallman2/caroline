import React from 'react';
import { Button } from '../ui/Button';
import styles from './TranscriptSidebar.module.css';

interface TranscriptEntry {
  text: string;
  isFinal: boolean;
  speaker?: string;
  timestamp?: string | number;
}

interface TranscriptSidebarProps {
  transcripts: TranscriptEntry[];
  isRecording: boolean;
  isMuted: boolean;
  globalMuted: boolean;
  loadingStatus?: { status: string; message: string; progress?: number } | null;
  mode: 'per-mic' | 'shared-mic';
  onModeToggle: () => void;
  language: string;
  onLanguageChange: (lang: string) => void;
  volume?: number;
  onToggleMute: () => void;
  userId?: string;
}

export const TranscriptSidebar: React.FC<TranscriptSidebarProps> = ({
  transcripts,
  isRecording,
  isMuted,
  globalMuted,
  loadingStatus,
  mode,
  onModeToggle,
  language,
  onLanguageChange,
  volume = 0,
  onToggleMute,
  userId
}) => {
  const isLoading = !!loadingStatus && loadingStatus.status !== 'ready' && loadingStatus.status !== 'error';

  return (
    <aside className={styles.sidebar}>
      <header className={styles.header}>
        <h3>RECORDS</h3>
        <button
          className={`${styles.modeToggle} ${mode === 'shared-mic' ? styles.active : ''}`}
          onClick={onModeToggle}
        >
          {mode === 'per-mic' ? 'INDIVIDUAL' : 'GROUP_SESSION'}
        </button>
      </header>
      
      <div className={styles.logContainer}>
        {transcripts.map((t, i) => (
          <div key={i} className={styles.entry}>
            <div className={styles.meta}>
              <span className={styles.timestamp}>
                {/* eslint-disable-next-line react-hooks/purity */}
                {new Date(t.timestamp ? Number(t.timestamp) : Date.now()).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
              <span className={`${styles.tag} ${t.speaker === userId ? styles.user : ''}`}>
                [{t.speaker === userId ? 'SELF' : 'PEER'}]
              </span>
            </div>
            <div className={`${styles.text} ${!t.isFinal ? styles.interim : ''}`}>
              {t.text}
              {!t.isFinal && '...'}
            </div>
          </div>
        ))}
        {transcripts.length === 0 && !isLoading && (
          <div className={styles.empty}>
            {globalMuted ? 'OFF_THE_RECORD' : 'WAITING_FOR_AUDIO_INGRESS...'}
          </div>
        )}
        {isLoading && (
          <div className={styles.loadingContainer}>
            <div className={styles.loadingMessage}>{loadingStatus?.message}</div>
            {loadingStatus?.progress !== undefined && (
              <div className={styles.progressBar}>
                <div 
                  className={styles.progressFill} 
                  style={{ width: `${loadingStatus.progress}%` }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div className={styles.footer}>
        <div className={styles.controls}>
          <div className={styles.selectGroup}>
            <select 
              className={styles.languageSelect}
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              disabled={isRecording || isLoading}
            >
              <option value="en">English</option>
              <option value="es">Spanish</option>
              <option value="fr">French</option>
              <option value="de">German</option>
              <option value="it">Italian</option>
              <option value="pt">Portuguese</option>
              <option value="nl">Dutch</option>
              <option value="ja">Japanese</option>
              <option value="ko">Korean</option>
              <option value="zh">Chinese</option>
            </select>
          </div>

          <div className={styles.actionRow}>
            <div className={styles.volumeMeter}>
              <div 
                className={styles.volumeBar} 
                style={{ height: `${isMuted || globalMuted ? 0 : volume * 100}%` }} 
              />
            </div>
            
            <Button
              className={styles.recordBtn}
              variant={isMuted || globalMuted ? 'danger' : 'primary'}
              recording={isRecording && !isMuted && !globalMuted}
              disabled={isLoading || globalMuted}
              onClick={onToggleMute}
            >
              {globalMuted ? '⌧ GLOBAL_MUTE' : isMuted ? '▶ UNMUTE' : isLoading ? '↻ INITIALIZING...' : '● MUTE'}
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
};
