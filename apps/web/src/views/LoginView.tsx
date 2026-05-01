import React, { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';
import './LoginView.css';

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
          // Redirect to the most recent lobby
          navigate(`/lobby/${lobbies[0].id}`);
          return;
        }
        
        navigate('/');
      };

      handlePostLogin();
    }
  }, [searchParams, login, navigate]);

  const handleLogin = (provider: 'google' | 'github' | 'dev') => {
    const origin = encodeURIComponent(window.location.origin);
    if (provider === 'dev') {
      window.location.href = `/auth/dev-login?origin=${origin}`;
    } else {
      window.location.href = AuthService.getLoginUrl(provider);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <h1>AUTHENTICATION_REQUIRED</h1>
          <p>Access the Caroline Facility via secure OAuth protocol.</p>
        </div>
        
        <div className="login-actions">
          <button 
            className="login-button primary"
            onClick={() => handleLogin('dev')}
          >
            Developer Access
          </button>
          
          <button 
            className="login-button"
            onClick={() => handleLogin('github')}
          >
            Sign in with GitHub
          </button>

          <button 
            className="login-button"
            onClick={() => handleLogin('google')}
          >
            Sign in with Google
          </button>
        </div>

        <div className="login-footer-meta">
          <div className="meta-item">
            PROTOCOL: <span className="meta-value">OAUTH_2.0</span>
          </div>
          <div className="meta-item">
            ENCRYPTION: <span className="meta-value">AES_256</span>
          </div>
        </div>
      </div>

      <footer className="global-footer">
        <div className="footer-copyright">
          © 2026 CAROLINE FACILITY. AUTHENTICATION PROTOCOL ACTIVE.
        </div>
        <div className="footer-links">
          <a href="#">Security</a>
          <a href="#">Terms</a>
          <a href="#">Privacy</a>
          <a href="#">Documentation</a>
        </div>
      </footer>
    </div>
  );
};
