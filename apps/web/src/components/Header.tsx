import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { ThemeToggle } from './ui/ThemeToggle';
import { SettingsDialog } from './settings/SettingsDialog';
import './Header.css';

interface HeaderProps {
  boardId?: string;
}

export const Header: React.FC<HeaderProps> = ({ boardId }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isSettingsOpen, setSettingsOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <>
      <header className="global-header">
        <div className="header-left">
          <Link to="/" className="header-logo">
            <span className="logo-text">CAROLINE</span>
            <span className="logo-version">v1.0</span>
          </Link>
          <nav className="header-nav">
            <Link to="/" className="nav-link">Dashboard</Link>
          </nav>
        </div>

        {boardId && (
          <div className="header-center">
            <div className="board-badge">
              <span className="badge-label">BOARD_ID:</span>
              <span className="badge-value">{boardId.toUpperCase()}</span>
            </div>
          </div>
        )}

        <div className="header-right">
          <div className="user-status">
            <div className="status-indicator active"></div>
            <span className="user-name">{user?.displayName || 'OPERATOR'}</span>
          </div>
          
          <div className="header-controls">
            <ThemeToggle />
            <a href="https://github.com" target="_blank" rel="noopener noreferrer" className="control-btn github" title="Source Code">
              <span className="material-icons">code</span>
            </a>
            <button className="control-btn" onClick={() => setSettingsOpen(true)} title="User Settings">
              <span className="material-icons">settings</span>
            </button>
            <button className="control-btn logout" onClick={handleLogout} title="Terminate Session">
              <span className="material-icons">power_settings_new</span>
              <span className="btn-text">LOGOUT</span>
            </button>
          </div>
        </div>
      </header>
      <SettingsDialog isOpen={isSettingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
};
