import React from 'react';
import { Button } from '../ui/Button';
import styles from './GlobalMuteBanner.module.css';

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
    <div className={`${styles.banner} ${awaitingConsent ? styles.awaitingConsent : styles.muted}`}>
      <div className={styles.content}>
        <span className={styles.icon}>
          {awaitingConsent ? '⟳' : '⚠'}
        </span>
        <div className={styles.text}>
          {awaitingConsent ? (
            <>
              <span className={styles.title}>RESUME REQUESTED</span>
              <span className={styles.subtitle}>
                {consentedCount}/{total} CONSENTED
              </span>
            </>
          ) : (
            <>
              <span className={styles.title}>OFF THE RECORD</span>
              <span className={styles.subtitle}>
                Transcription paused by user {initiatorId.slice(0, 8)}
              </span>
            </>
          )}
        </div>
      </div>

      <div className={styles.actions}>
        {awaitingConsent ? (
          !hasCurrentUserConsented && (
            <Button variant="primary" onClick={onConsent}>
              CONSENT
            </Button>
          )
        ) : (
          !isCurrentUserInitiated && (
            <Button variant="outline" onClick={onRequestUnmute}>
              REQUEST UNMUTE
            </Button>
          )
        )}
      </div>
    </div>
  );
};
