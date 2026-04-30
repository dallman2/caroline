import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';

export const DashboardView: React.FC = () => {
  const { user, logout } = useAuth();
  const [lobbies, setLobbies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const navigate = useNavigate();

  const fetchLobbies = async () => {
    setLoading(true);
    const data = await AuthService.getLobbies();
    setLobbies(data);
    setLoading(false);
  };

  useEffect(() => {
    fetchLobbies();
  }, []);

  const handleCreateLobby = async () => {
    setIsCreating(true);
    const name = prompt('Enter a name for your whiteboard:', 'My Whiteboard');
    if (name) {
      const newLobby = await AuthService.createLobby(name);
      if (newLobby) {
        navigate(`/lobby/${newLobby.id}`);
      }
    }
    setIsCreating(false);
  };

  const handleJoinLobby = (id: string) => {
    navigate(`/lobby/${id}`);
  };

  if (loading) {
    return <div style={{ padding: '2rem' }}>Loading your lobbies...</div>;
  }

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto', padding: '2rem', fontFamily: 'sans-serif' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1>Your Whiteboards</h1>
          <p>Welcome back, {user?.displayName}</p>
        </div>
        <button 
          onClick={logout}
          style={{ padding: '8px 16px', backgroundColor: '#f44336', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          Logout
        </button>
      </header>

      <div style={{ marginBottom: '2rem' }}>
        <button 
          onClick={handleCreateLobby}
          disabled={isCreating}
          style={{ 
            padding: '12px 24px', 
            backgroundColor: '#2196F3', 
            color: 'white', 
            border: 'none', 
            borderRadius: '4px', 
            fontSize: '1rem', 
            fontWeight: 'bold',
            cursor: isCreating ? 'not-allowed' : 'pointer' 
          }}
        >
          {isCreating ? 'Creating...' : '+ New Whiteboard'}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1rem' }}>
        {lobbies.map((lobby) => (
          <div 
            key={lobby.id} 
            onClick={() => handleJoinLobby(lobby.id)}
            style={{ 
              padding: '1.5rem', 
              border: '1px solid #ddd', 
              borderRadius: '8px', 
              cursor: 'pointer',
              backgroundColor: 'white',
              transition: 'transform 0.1s',
              boxShadow: '0 2px 4px rgba(0,0,0,0.05)'
            }}
            onMouseOver={(e) => e.currentTarget.style.transform = 'scale(1.02)'}
            onMouseOut={(e) => e.currentTarget.style.transform = 'scale(1)'}
          >
            <h3 style={{ margin: '0 0 0.5rem 0' }}>{lobby.name || 'Untitled'}</h3>
            <span style={{ fontSize: '0.8rem', color: '#888' }}>
              Created: {new Date(lobby.createdAt).toLocaleDateString()}
            </span>
          </div>
        ))}
        {lobbies.length === 0 && !loading && (
          <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '3rem', border: '2px dashed #ddd', borderRadius: '8px', color: '#888' }}>
            No whiteboards yet. Create one to get started!
          </div>
        )}
      </div>
    </div>
  );
};
