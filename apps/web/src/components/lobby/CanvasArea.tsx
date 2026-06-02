import React, { useState, useEffect, useCallback } from 'react';
import { Tldraw, type TLStore, type Editor } from 'tldraw';
import { useTheme } from '../../hooks/useTheme';
import { SnippingTool } from './SnippingTool';
import styles from './CanvasArea.module.css';

interface CanvasAreaProps {
  store: TLStore;
  lobbyId: string;
  snipMode: boolean;
  onToggleSnip: () => void;
  onEditorMount?: (editor: Editor) => void;
}

export const CanvasArea: React.FC<CanvasAreaProps> = ({ store, lobbyId, snipMode, onToggleSnip, onEditorMount }) => {
  const { colorMode } = useTheme();
  const isCanvasDark = colorMode.startsWith('dark') || colorMode.endsWith('blackboard');
  const [editor, setEditor] = useState<Editor | null>(null);

  useEffect(() => {
    if (editor) {
      editor.user.updateUserPreferences({ colorScheme: isCanvasDark ? 'dark' : 'light' });
    }
  }, [editor, isCanvasDark]);

  const handleSnipClose = useCallback(() => {
    onToggleSnip();
  }, [onToggleSnip]);

  return (
    <main className={styles.canvasArea}>
      <Tldraw 
        autoFocus 
        store={store}
        hideUi
        inferDarkMode={false}
        onMount={(e) => {
          setEditor(e);
          onEditorMount?.(e);
          e.user.updateUserPreferences({ colorScheme: isCanvasDark ? 'dark' : 'light' });
          console.log(`Lobby ${lobbyId} mounted`);
        }}
      />
      {snipMode && editor && (
        <SnippingTool editor={editor} onClose={handleSnipClose} />
      )}
      {editor && (
        <button
          className={styles.snipBtn}
          onClick={onToggleSnip}
          title={snipMode ? 'Cancel snip (Esc)' : 'Snip canvas region (Ctrl+Shift+S)'}
        >
          {snipMode ? 'Cancel' : 'Snip'}
        </button>
      )}
    </main>
  );
};
