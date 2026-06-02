import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';
import { useDashboardWebMCPTools } from '../hooks/useDashboardWebMCPTools';
import { Header } from '../components/Header';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { LobbyCard } from '../components/dashboard/LobbyCard';
import type { LobbySummary } from '@caroline/shared';
import styles from './DashboardView.module.css';

export const DashboardView: React.FC = () => {
  const { user, logout } = useAuth();
  const [lobbies, setLobbies] = useState<LobbySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [newLobbyName, setNewLobbyName] = useState('My Whiteboard');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name?: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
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
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchLobbies();
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  useDashboardWebMCPTools({
    navigate,
    logout: handleLogout,
    createLobby: async (name: string) => {
      const lobby = await AuthService.createLobby(name);
      return lobby as { id: string } | null;
    },
    deleteLobby: async (id: string) => {
      return AuthService.deleteLobby(id);
    },
  });

  const handleDeleteLobby = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    const deleted = await AuthService.deleteLobby(deleteTarget.id);
    if (deleted) {
      setLobbies(prev => prev.filter(l => l.id !== deleteTarget.id));
    }
    setIsDeleting(false);
    setDeleteTarget(null);
  };

  const handleCreateLobby = async () => {
    if (!newLobbyName.trim()) return;
    
    setIsCreating(true);
    try {
      const newLobby = await AuthService.createLobby(newLobbyName.trim());
      if (newLobby) {
        setIsCreateDialogOpen(false);
        navigate(`/lobby/${newLobby.id}`);
      }
    } catch (error) {
      console.error('Failed to create lobby:', error);
    } finally {
      setIsCreating(false);
    }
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
          <Button onClick={() => setIsCreateDialogOpen(true)} disabled={isCreating}>
            + CREATE_NEW_LOBBY
          </Button>
        </div>

        <div className={styles.grid}>
          {lobbies.map((lobby) => (
            <LobbyCard 
              key={lobby.id} 
              lobby={lobby} 
              onJoin={(id) => navigate(`/lobby/${id}`)} 
              onDeleteRequest={() => setDeleteTarget({ id: lobby.id, name: lobby.name })}
            />
          ))}

          {lobbies.length === 0 && (
            <div className={styles.emptyState}>
              NO_ACTIVE_LOBBIES_FOUND. CREATE_ONE_TO_BEGIN.
            </div>
          )}
        </div>
      </main>

      <Dialog
        isOpen={!!deleteTarget}
        onClose={() => { if (!isDeleting) setDeleteTarget(null); }}
        title="DELETE_LOBBY"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>
              CANCEL
            </Button>
            <Button variant="danger" onClick={handleDeleteLobby} disabled={isDeleting}>
              {isDeleting ? 'DELETING...' : 'DELETE'}
            </Button>
          </>
        }
      >
        <p>CONFIRM_DELETION_OF_{((deleteTarget?.name || 'UNTITLED_BOARD') as string).toUpperCase()}?</p>
      </Dialog>

      <Dialog
        isOpen={isCreateDialogOpen}
        onClose={() => setIsCreateDialogOpen(false)}
        title="CREATE_NEW_WHITEBOARD"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsCreateDialogOpen(false)} disabled={isCreating}>
              CANCEL
            </Button>
            <Button onClick={handleCreateLobby} disabled={isCreating || !newLobbyName.trim()}>
              {isCreating ? 'CREATING...' : 'INITIATE_LOBBY'}
            </Button>
          </>
        }
      >
        <div className={styles.dialogContent}>
          <form
            data-toolname="create_lobby"
            data-tooldescription="Create a new whiteboard lobby with a given name"
            onSubmit={(e) => {
              e.preventDefault();
              handleCreateLobby();
            }}
          >
            <label htmlFor="lobby-name">WHITEBOARD_DESIGNATION</label>
            <input
              id="lobby-name"
              name="name"
              type="text"
              value={newLobbyName}
              data-toolparamdescription="The name for the new whiteboard lobby"
              onChange={(e) => setNewLobbyName(e.target.value)}
              placeholder="Enter whiteboard name..."
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isCreating && newLobbyName.trim()) {
                  handleCreateLobby();
                }
              }}
            />
          </form>
        </div>
      </Dialog>
    </div>
  );
};
