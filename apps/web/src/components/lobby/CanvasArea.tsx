import React, { useState, useEffect, useCallback } from 'react';
import { Tldraw, type TLStore, type Editor } from 'tldraw';
import { useTheme } from '../../hooks/useTheme';
import { SnippingTool } from './SnippingTool';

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
    <main className="w-full h-full relative overflow-hidden">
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
        <SnippingTool editor={editor} lobbyId={lobbyId} onClose={handleSnipClose} />
      )}
      {editor && (
        <button
          className="absolute top-4 right-4 z-10 px-3 py-1.5 bg-bg-inset border border-border rounded-sm font-mono text-[11px] text-text cursor-pointer transition-colors hover:bg-bg hover:text-text-h"
          onClick={onToggleSnip}
          title={snipMode ? 'Cancel snip (Esc)' : 'Snip canvas region (Ctrl+Shift+S)'}
        >
          {snipMode ? 'Cancel' : 'Snip'}
        </button>
      )}
    </main>
  );
};
