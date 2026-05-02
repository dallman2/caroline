import React from 'react';
import { Tldraw, type TLStore } from 'tldraw';
import styles from './CanvasArea.module.css';

interface CanvasAreaProps {
  store: TLStore;
  lobbyId: string;
}

export const CanvasArea: React.FC<CanvasAreaProps> = ({ store, lobbyId }) => {
  return (
    <main className={styles.canvasArea}>
      <Tldraw 
        autoFocus 
        store={store}
        hideUi
        onMount={(editor) => {
          console.log(`Lobby ${lobbyId} mounted`, editor);
        }}
      />
    </main>
  );
};
