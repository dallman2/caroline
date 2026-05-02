import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';
import { Header } from '../components/Header';
import { Button } from '../components/ui/Button';
import { LobbyCard } from '../components/dashboard/LobbyCard';
import styles from './DashboardView.module.css';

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

  if (loading) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.main}>
          <div className={styles.emptyState}>INITIALIZING_FACILITY_DATA...</div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />
      <header className={styles.header}>
        <div>
          <div className={styles.userLabel}>FACILITY_ACCESS_GRANTED</div>
          <h1>ACTIVE_LOBBIES</h1>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.userInfo}>
            <div className={styles.userLabel}>IDENT_VERIFIED</div>
            <div className={styles.userName}>{user?.displayName || 'UNKNOWN_USER'}</div>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.controlsBar}>
          <Button onClick={handleCreateLobby} disabled={isCreating}>
            {isCreating ? 'CREATING...' : '+ CREATE_NEW_LOBBY'}
          </Button>
        </div>

        <div className={styles.grid}>
          {lobbies.map((lobby) => (
            <LobbyCard 
              key={lobby.id} 
              lobby={lobby} 
              onJoin={(id) => navigate(`/lobby/${id}`)} 
            />
          ))}

          {lobbies.length === 0 && (
            <div className={styles.emptyState}>
              NO_ACTIVE_LOBBIES_FOUND. CREATE_ONE_TO_BEGIN.
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
