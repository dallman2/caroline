import React, { useState, useEffect } from 'react';
import { Tldraw, type TLStore, type Editor } from 'tldraw';
import { useTheme } from '../../hooks/useTheme';
import styles from './CanvasArea.module.css';

interface CanvasAreaProps {
  store: TLStore;
  lobbyId: string;
}

export const CanvasArea: React.FC<CanvasAreaProps> = ({ store, lobbyId }) => {
  const { colorMode } = useTheme();
  const isCanvasDark = colorMode.startsWith('dark') || colorMode.endsWith('blackboard');
  const [editor, setEditor] = useState<Editor | null>(null);

  useEffect(() => {
    if (editor) {
      editor.user.updateUserPreferences({ colorScheme: isCanvasDark ? 'dark' : 'light' });
    }
  }, [editor, isCanvasDark]);

  return (
    <main className={styles.canvasArea}>
      <Tldraw 
        autoFocus 
        store={store}
        hideUi
        inferDarkMode={false}
        onMount={(e) => {
          setEditor(e);
          e.user.updateUserPreferences({ colorScheme: isCanvasDark ? 'dark' : 'light' });
          console.log(`Lobby ${lobbyId} mounted`);
        }}
      />
    </main>
  );
};
