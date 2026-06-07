import React from 'react';
import { Button } from '../ui/Button';

interface GlobalMuteBannerProps {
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

export const GlobalMuteBanner: React.FC<GlobalMuteBannerProps> = ({
  muted,
  awaitingConsent,
  initiatorId,
  consentedCount,
  pendingCount,
  isCurrentUserInitiated,
  hasCurrentUserConsented,
  onRequestUnmute,
  onConsent
}) => {
  if (!muted) return null;

  const total = consentedCount + pendingCount;

  return (
    <div className={`flex items-center justify-between px-4 py-2 font-mono text-[11px] tracking-wider border-b border-border z-[55] relative ${awaitingConsent ? 'bg-aperture-orange/10 text-aperture-orange' : 'bg-aperture-rust/15 text-aperture-rust'}`}>
      <div className="flex items-center gap-3">
        <span className="text-sm">
          {awaitingConsent ? '\u27f3' : '\u26a0'}
        </span>
        <div className="flex flex-col gap-0.5">
          {awaitingConsent ? (
            <>
              <span className="font-semibold">Resume Requested</span>
              <span className="text-[9px] opacity-70">
                {consentedCount}/{total} Consented
              </span>
            </>
          ) : (
            <>
              <span className="font-semibold">Paused</span>
              <span className="text-[9px] opacity-70">
                Transcription paused by user {initiatorId.slice(0, 8)}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {awaitingConsent ? (
          !hasCurrentUserConsented && (
            <Button variant="primary" onClick={onConsent}>
              CONSENT
            </Button>
          )
        ) : (
          !isCurrentUserInitiated && (
            <Button variant="outline" onClick={onRequestUnmute}>
              Request Unmute
            </Button>
          )
        )}
      </div>
    </div>
  );
};
