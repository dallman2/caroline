/* eslint-disable no-restricted-syntax */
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

export const DashboardView: React.FC = () => {
  const { logout } = useAuth();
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
    joinLobby: async (id: string) => {
      return AuthService.joinLobby(id);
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
        navigate(`/lobby/${newLobby.id}`, { state: { name: newLobby.name || newLobbyName } });
      }
    } catch (error) {
      console.error('Failed to create lobby:', error);
    } finally {
      setIsCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-aperture-white">
        <Header currentPage="Dashboard" />
        <div className="flex-1 px-[3.75rem] py-10">
          <div className="text-center py-20 font-mono text-sm opacity-50 tracking-wider">Loading...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-aperture-white">
      <Header currentPage="Dashboard" onCreateLobby={() => setIsCreateDialogOpen(true)} />

      <main className="flex-1 px-[3.75rem] py-6">
        <div className="grid gap-6" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(18.75rem, 1fr))' }}>
          {lobbies.map((lobby) => (
            <LobbyCard 
              key={lobby.id} 
              lobby={lobby} 
              onJoin={(id) => navigate(`/lobby/${id}`)} 
              onDeleteRequest={() => setDeleteTarget({ id: lobby.id, name: lobby.name })}
            />
          ))}

          {lobbies.length === 0 && (
            <div className="col-span-full text-center py-20 font-mono text-sm opacity-50 tracking-wider">
              NO ACTIVE LOBBIES FOUND. CREATE ONE TO BEGIN.
            </div>
          )}
        </div>
      </main>

      <Dialog
        isOpen={!!deleteTarget}
        onClose={() => { if (!isDeleting) setDeleteTarget(null); }}
        title="DELETE LOBBY"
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
        <p>Confirm deletion of {deleteTarget?.name || 'Unknown Whiteboard'}?</p>
      </Dialog>

      <Dialog
        isOpen={isCreateDialogOpen}
        onClose={() => setIsCreateDialogOpen(false)}
        title="Create New Whiteboard"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsCreateDialogOpen(false)} disabled={isCreating}>
              CANCEL
            </Button>
            <Button onClick={handleCreateLobby} disabled={isCreating || !newLobbyName.trim()}>
              {isCreating ? 'Creating...' : 'Create Lobby'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <form
            data-toolname="create_lobby"
            data-tooldescription="Create a new whiteboard lobby with a given name"
            onSubmit={(e) => {
              e.preventDefault();
              handleCreateLobby();
            }}
          >
            <label htmlFor="lobby-name">Board Name</label>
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
