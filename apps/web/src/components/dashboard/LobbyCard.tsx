import React from 'react';
import { Button } from '../ui/Button';
import styles from './LobbyCard.module.css';

interface Lobby {
  id: string;
  name?: string;
  createdAt: string;
}

interface LobbyCardProps {
  lobby: Lobby;
  onJoin: (id: string) => void;
}

export const LobbyCard: React.FC<LobbyCardProps> = ({ lobby, onJoin }) => {
  return (
    <div className={styles.card} onClick={() => onJoin(lobby.id)}>
      <div className={styles.header}>
        <h2 className={styles.title}>{lobby.name || 'UNTITLED_BOARD'}</h2>
        <span className={styles.status}>ACTIVE</span>
      </div>
      
      <div className={styles.meta}>
        <div className={styles.metaItem}>
          <span className={styles.label}>ID:</span>
          <span className={styles.value}>{(lobby.id.split('-')[0] ?? '').toUpperCase()}</span>
        </div>
        <div className={styles.metaItem}>
          <span className={styles.label}>DATE:</span>
          <span className={styles.value}>{new Date(lobby.createdAt).toLocaleDateString()}</span>
        </div>
      </div>

      <Button className={styles.joinBtn} variant="outline">
        JOIN_SESSION
      </Button>
    </div>
  );
};
