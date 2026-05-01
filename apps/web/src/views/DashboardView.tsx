import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';
import { Header } from '../components/Header';
import './DashboardView.css';

export const DashboardView: React.FC = () => {
  const { user } = useAuth();
  const [lobbies, setLobbies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const navigate = useNavigate();

  const fetchLobbies = async () => {
    setLoading(true);
    try {
      const data = await AuthService.getLobbies();
      setLobbies(data);
    } catch (error) {
      console.error('Failed to fetch lobbies:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLobbies();
  }, []);

  const handleCreateLobby = async () => {
    setIsCreating(true);
    const name = prompt('Enter a name for your whiteboard:', 'My Whiteboard');
    if (name) {
      try {
        const newLobby = await AuthService.createLobby(name);
        if (newLobby) {
          navigate(`/lobby/${newLobby.id}`);
        }
      } catch (error) {
        console.error('Failed to create lobby:', error);
      }
    }
    setIsCreating(false);
  };

  const handleJoinLobby = (id: string) => {
    navigate(`/lobby/${id}`);
  };

  if (loading) {
    return (
      <div className="dashboard-container">
        <Header />
        <div className="dashboard-main">
          <div className="empty-state">INITIALIZING_FACILITY_DATA...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-container">
      <Header />
      <header className="dashboard-header">
        <div>
          <div className="user-label">FACILITY_ACCESS_GRANTED</div>
          <h1>ACTIVE_LOBBIES</h1>
        </div>
        <div className="header-actions">
          <div className="user-info">
            <div className="user-label">IDENT_VERIFIED</div>
            <div className="user-name">{user?.displayName || 'UNKNOWN_USER'}</div>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        <div className="controls-bar">
          <button 
            className="btn-primary" 
            onClick={handleCreateLobby}
            disabled={isCreating}
          >
            {isCreating ? 'CREATING...' : '+ CREATE_NEW_LOBBY'}
          </button>
        </div>

        <div className="lobby-grid">
          {lobbies.map((lobby) => (
            <div 
              key={lobby.id} 
              className="lobby-card"
              onClick={() => handleJoinLobby(lobby.id)}
            >
              <div className="card-header">
                <h2>{lobby.name || 'UNTITLED_BOARD'}</h2>
                <span className="status-badge">ACTIVE</span>
              </div>
              
              <div className="card-meta">
                <div className="meta-icon-text">
                  <span>ID:</span>
                  <span>{lobby.id.split('-')[0].toUpperCase()}</span>
                </div>
                <div className="meta-icon-text">
                  <span>DATE:</span>
                  <span>{new Date(lobby.createdAt).toLocaleDateString()}</span>
                </div>
              </div>

              <button className="join-button">JOIN_SESSION</button>
            </div>
          ))}

          {lobbies.length === 0 && (
            <div className="empty-state">
              NO_ACTIVE_LOBBIES_FOUND. CREATE_ONE_TO_BEGIN.
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
