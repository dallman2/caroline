import React from 'react';
import { Button } from '../ui/Button';

interface TranscriptEntry {
  text: string;
  isFinal: boolean;
  speaker?: string;
  timestamp?: string | number;
}

interface GlobalMuteStatus {
  muted: boolean;
  awaitingConsent: boolean;
  initiatorId: string;
  consentedCount: number;
  pendingCount: number;
  isCurrentUserInitiated: boolean;
  hasCurrentUserConsented: boolean;
  onRequestUnmute: () => void;
  onConsent: () => void;
}

interface TranscriptSidebarProps {
  transcripts: TranscriptEntry[];
  loadingStatus?: { status: string; message: string; progress?: number } | null;
  mode: 'per-mic' | 'shared-mic';
  onModeToggle: () => void;
  userId?: string;
  participantNames?: Map<string, string>;
  globalMuteStatus?: GlobalMuteStatus;
}

export const TranscriptSidebar: React.FC<TranscriptSidebarProps> = ({
  transcripts,
  loadingStatus,
  mode,
  onModeToggle,
  userId,
  participantNames,
  globalMuteStatus,
}) => {
  const isLoading = !!loadingStatus && loadingStatus.status !== 'ready' && loadingStatus.status !== 'error';

  return (
    <aside className="w-full h-full flex flex-col bg-bg-inset/30">
      <header className="h-12 flex items-center justify-end px-4 border-b border-border bg-bg/20">
        <button
          className={`text-[9px] px-2 py-1 border border-border bg-bg-inset text-text font-mono cursor-pointer rounded-xs ${mode === 'shared-mic' ? 'bg-accent text-white border-accent' : ''}`}
          onClick={onModeToggle}
        >
          {mode === 'per-mic' ? 'Individual' : 'Group Session'}
        </button>
      </header>

      {globalMuteStatus && globalMuteStatus.muted && (
        <div className={`flex items-center justify-between px-3 py-1.5 text-[10px] font-mono tracking-wider border-b border-border ${globalMuteStatus.awaitingConsent ? 'bg-aperture-orange/10 text-aperture-orange' : 'bg-aperture-rust/15 text-aperture-rust'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs flex-shrink-0">
              {globalMuteStatus.awaitingConsent ? '\u27f3' : '\u26a0'}
            </span>
            <div className="flex flex-col min-w-0">
              <span className="font-semibold truncate">
                {globalMuteStatus.awaitingConsent ? 'Resume Requested' : 'Paused'}
              </span>
              <span className="text-[8px] opacity-70 truncate">
                {globalMuteStatus.awaitingConsent
                  ? `${globalMuteStatus.consentedCount}/${globalMuteStatus.consentedCount + globalMuteStatus.pendingCount} Consented`
                  : `by ${globalMuteStatus.initiatorId.slice(0, 8)}`}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0 ml-2">
            {globalMuteStatus.awaitingConsent
              ? !globalMuteStatus.hasCurrentUserConsented && (
                  <Button variant="primary" onClick={globalMuteStatus.onConsent} className="text-[10px] px-2 py-1">
                    CONSENT
                  </Button>
                )
              : !globalMuteStatus.isCurrentUserInitiated && (
                  <Button variant="outline" onClick={globalMuteStatus.onRequestUnmute} className="text-[10px] px-2 py-1">
                    Request
                  </Button>
                )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
        {transcripts.map((t, i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-center gap-2 font-mono text-[9px]">
              <span className="text-text opacity-60">
                {/* eslint-disable-next-line react-hooks/purity */}
                {new Date(t.timestamp ? Number(t.timestamp) : Date.now()).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
              <span className={`text-accent font-bold ${t.speaker === userId ? 'text-accent-secondary' : ''}`}>
                [{t.speaker === userId ? 'You' : (participantNames?.get(t.speaker || '') || t.speaker || 'Participant')}]
              </span>
            </div>
            <div className={`text-[13px] leading-relaxed text-text-h ${!t.isFinal ? 'opacity-60 italic' : ''}`}>
              {t.text}
              {!t.isFinal && '...'}
            </div>
          </div>
        ))}
        {transcripts.length === 0 && !isLoading && (
          <div className="text-text opacity-50 text-center mt-10 text-[11px] font-mono tracking-wider">
            {globalMuteStatus?.muted ? 'Paused' : 'Waiting for audio...'}
          </div>
        )}
        {isLoading && (
          <div className="flex flex-col gap-3 mt-5 p-4 bg-bg/30 border border-border rounded-sm">
            <div className="text-[11px] font-mono text-text text-center">{loadingStatus?.message}</div>
            {loadingStatus?.progress !== undefined && (
              <div className="w-full h-1 bg-bg-inset rounded-sm overflow-hidden">
                <div 
                  className="h-full bg-accent transition-[width] duration-300" 
                  style={{ width: `${loadingStatus.progress}%` }}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
