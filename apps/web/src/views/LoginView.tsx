import React, { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';
import { Button } from '../components/ui/Button';
import styles from './LoginView.module.css';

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
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1>AUTHENTICATION_REQUIRED</h1>
          <p>Access the Caroline Facility via secure OAuth protocol.</p>
        </div>
        
        <div className={styles.actions}>
          <Button 
            className={styles.loginBtn}
            onClick={() => handleLogin('dev')}
          >
            Developer Access
          </Button>
          
          <Button 
            variant="outline"
            className={styles.loginBtn}
            onClick={() => handleLogin('github')}
          >
            Sign in with GitHub
          </Button>

          <Button 
            variant="outline"
            className={styles.loginBtn}
            onClick={() => handleLogin('google')}
          >
            Sign in with Google
          </Button>
        </div>

        <div className={styles.footerMeta}>
          <div className={styles.metaItem}>
            PROTOCOL: <span className={styles.metaValue}>OAUTH_2.0</span>
          </div>
          <div className={styles.metaItem}>
            ENCRYPTION: <span className={styles.metaValue}>AES_256</span>
          </div>
        </div>
      </div>

      <footer className={styles.globalFooter}>
        <div className={styles.copyright}>
          © 2026 CAROLINE FACILITY. AUTHENTICATION PROTOCOL ACTIVE.
        </div>
        <div className={styles.links}>
          <a href="#">Security</a>
          <a href="#">Terms</a>
          <a href="#">Privacy</a>
          <a href="#">Documentation</a>
        </div>
      </footer>
    </div>
  );
};
