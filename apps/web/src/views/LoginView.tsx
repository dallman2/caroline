import React, { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';

export const LoginView: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useAuth();

  useEffect(() => {
    const token = searchParams.get('token');
    if (token) {
      const handlePostLogin = async () => {
        login(token);
        
        // Auto-provisioning logic
        const lobbies = await AuthService.getLobbies();
        if (lobbies.length === 0) {
          const newLobby = await AuthService.createLobby('My First Whiteboard');
          if (newLobby) {
            navigate(`/lobby/${newLobby.id}`);
            return;
          }
        } else {
          // Redirect to the most recent lobby or a lobby list if we had one
          navigate(`/lobby/${lobbies[0].id}`);
          return;
        }
        
        navigate('/');
      };

      handlePostLogin();
    }
  }, [searchParams, login, navigate]);

  const handleLogin = (provider: 'google' | 'github' | 'dev') => {
    if (provider === 'dev') {
      window.location.href = '/auth/dev-login';
    } else {
      window.location.href = AuthService.getLoginUrl(provider);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', fontFamily: 'sans-serif' }}>
      <h1>Welcome to Caroline</h1>
      <p>Please sign in to continue</p>
      <div style={{ display: 'flex', gap: '1rem', flexDirection: 'column' }}>
        <button 
          onClick={() => handleLogin('dev')}
          style={{ padding: '10px 20px', cursor: 'pointer', backgroundColor: '#4CAF50', color: 'white', border: 'none', borderRadius: '4px', fontWeight: 'bold' }}
        >
          Developer Quick Login
        </button>
        <div style={{ display: 'flex', gap: '1rem' }}>
          <button onClick={() => handleLogin('google')} style={{ padding: '8px 16px', cursor: 'pointer' }}>Sign in with Google</button>
          <button onClick={() => handleLogin('github')} style={{ padding: '8px 16px', cursor: 'pointer' }}>Sign in with GitHub</button>
        </div>
      </div>
    </div>
  );
};
