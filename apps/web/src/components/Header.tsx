import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { ThemeToggle } from './ui/ThemeToggle';
import { SettingsDialog } from './settings/SettingsDialog';
import { Button } from './ui/Button';

interface HeaderProps {
  boardId?: string;
  currentPage?: string;
  onCreateLobby?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ boardId, currentPage, onCreateLobby }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isSettingsOpen, setSettingsOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const pageLabel = currentPage ?? (boardId ? `Board: ${boardId}` : null);

  return (
    <>
      <header className="flex items-center justify-between h-14 px-6 bg-bg border-b border-border flex-shrink-0 z-[60]">
        <div className="flex items-center gap-8">
          <Link to="/" className="flex items-baseline gap-2 no-underline text-text-h" title="Go to Dashboard">
            <span className="font-heading text-lg font-extrabold tracking-widest">CAROLINE</span>
            <span className="font-mono text-[10px] text-text opacity-50">v1.0</span>
          </Link>
        </div>

        {pageLabel && (
          <div className="absolute left-1/2 -translate-x-1/2 font-mono text-[11px] tracking-wider uppercase text-text/50">
            {pageLabel}
          </div>
        )}

        <div className="flex items-center gap-8">
          {onCreateLobby && (
            <Button variant="primary" onClick={onCreateLobby} className="text-[10px] px-3 py-1.5">
              + CREATE
            </Button>
          )}
          <div className="flex items-center gap-2.5 pr-6 border-r border-border">
            <div className="w-1.5 h-1.5 rounded-full bg-text group-[.active]:bg-aperture-green group-[.active]:shadow-[0_0_8px_var(--aperture-green)]" />
            <span className="font-mono text-[11px] font-semibold text-text-h uppercase">{user?.displayName || 'User'}</span>
          </div>
          
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <a href="https://github.com/dallman2/caroline" target="_blank" rel="noopener noreferrer" className="flex items-center justify-center w-8 h-8 bg-transparent border border-transparent rounded-sm text-text transition-all hover:bg-bg-inset hover:border-border hover:text-text-h no-underline" title="Source Code">
              <span className="material-icons text-lg">code</span>
            </a>
            <button className="flex items-center justify-center h-8 px-2 bg-transparent border border-transparent rounded-sm text-text cursor-pointer transition-all hover:bg-bg-inset hover:border-border hover:text-text-h" onClick={() => setSettingsOpen(true)} title="User Settings">
              <span className="material-icons text-lg">settings</span>
            </button>
            <button className="flex items-center justify-center h-8 px-2 bg-transparent border border-border rounded-sm text-text cursor-pointer transition-all hover:text-aperture-rust hover:border-aperture-rust hover:bg-aperture-rust/5" onClick={handleLogout} title="Terminate Session">
              <span className="material-icons text-lg">logout</span>
              <span className="font-mono text-[10px] font-bold ml-1.5 tracking-wider">Logout</span>
            </button>
          </div>
        </div>
      </header>
      <SettingsDialog isOpen={isSettingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
};
