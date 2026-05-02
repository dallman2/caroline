import React from 'react';
import type { User } from '@caroline/shared';
import { StatusDot } from '../ui/StatusDot';
import styles from './ParticipantsSidebar.module.css';

interface ParticipantsSidebarProps {
  user: User | null;
}

export const ParticipantsSidebar: React.FC<ParticipantsSidebarProps> = ({ user }) => {
  return (
    <aside className={styles.sidebar}>
      <header className={styles.header}>
        <h3>FACILITY_STATUS</h3>
      </header>
      <div className={styles.content}>
        <div className={`${styles.participantItem} ${styles.active}`}>
          <StatusDot status="active" />
          <div className={styles.participantInfo}>
            <span className={styles.name}>{user?.displayName || 'LOCAL_USER'}</span>
            <span className={styles.metadata}>ORIGIN: LOCALHOST</span>
          </div>
        </div>
        
        {/* Mock participants */}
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
