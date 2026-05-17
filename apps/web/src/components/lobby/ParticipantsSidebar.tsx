import React, { useEffect, useRef } from 'react';
import type { User } from '@caroline/shared';
import { StatusDot } from '../ui/StatusDot';
import styles from './ParticipantsSidebar.module.css';

interface ParticipantsSidebarProps {
  user: User | null;
  videoStream: MediaStream | null;
  globalMuted: boolean;
}

export const ParticipantsSidebar: React.FC<ParticipantsSidebarProps> = ({
  user,
  videoStream,
  globalMuted
}) => {
  const selfVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = selfVideoRef.current;
    if (el && videoStream) {
      el.srcObject = videoStream;
    }
    return () => {
      if (el) {
        el.srcObject = null;
      }
    };
  }, [videoStream]);

  const hasVideo = videoStream !== null;
  const displayName = user?.displayName || 'LOCAL_USER';

  return (
    <aside className={styles.sidebar}>
      <header className={styles.header}>
        <h3>FACILITY_STATUS</h3>
      </header>
      <div className={styles.content}>
        {hasVideo ? (
          <div className={`${styles.participantItem} ${styles.active} ${styles.selfVideoTile}`}>
            <div className={styles.tileLabel}>SELF</div>
            <div className={styles.videoWrapper}>
              <video
                ref={selfVideoRef}
                className={styles.video}
                autoPlay
                muted
                playsInline
              />
              {globalMuted && (
                <div className={styles.mutedOverlay}>OFF THE RECORD</div>
              )}
            </div>
            <div className={styles.participantInfo}>
              <span className={styles.name}>{displayName}</span>
              <span className={styles.metadata}>ORIGIN: LOCALHOST</span>
            </div>
          </div>
        ) : (
          <div className={`${styles.participantItem} ${styles.active}`}>
            <StatusDot status="active" />
            <div className={styles.participantInfo}>
              <span className={styles.name}>{displayName}</span>
              <span className={styles.metadata}>ORIGIN: LOCALHOST</span>
            </div>
          </div>
        )}

        <div className={`${styles.participantItem} ${styles.offline}`}>
          <StatusDot status="offline" />
          <div className={styles.participantInfo}>
            <span className={styles.name}>PARTICIPANT_B</span>
            <span className={styles.metadata}>OFFLINE</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
