import React, { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';
import { Button } from '../components/ui/Button';
import styles from './LoginView.module.css';

import { ParticleBackground } from './ParticleBackground';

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
          const firstLobby = lobbies[0];
          if (firstLobby) {
            navigate(`/lobby/${firstLobby.id}`);
            return;
          }
        }
        
        navigate('/');
      };

      void handlePostLogin();
    }
  }, [searchParams, login, navigate]);

  const handleLogin = (provider: 'google' | 'github') => {
    window.location.href = AuthService.getLoginUrl(provider);
  };

  return (
    <div className={styles.container}>
      <ParticleBackground />
      <div className={styles.card}>
        <div className={styles.header}>
          <h1>Caroline</h1>
        </div>

        <div className={styles.actions}>
          <form
            data-toolname="authenticate"
            data-tooldescription="Authenticate with the Caroline facility via OAuth"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.target as HTMLFormElement;
              const provider = form.authprovider?.value || 'google';
              handleLogin(provider as 'google' | 'github');
            }}
          >
            <input type="hidden" name="authprovider" value="google" />
            <Button
              type="submit"
              variant="outline"
              className={styles.loginBtn}
              onClick={(e) => {
                e.preventDefault();
                handleLogin('google');
              }}
            >
              <svg className={styles.btnIcon} aria-hidden="true">
                <use xlinkHref="/icons.svg#google-icon" />
              </svg>
              Sign in with Google
            </Button>

            <Button
              type="submit"
              variant="outline"
              className={styles.loginBtn}
              onClick={(e) => {
                e.preventDefault();
                handleLogin('github');
              }}
            >
              <svg className={styles.btnIcon} aria-hidden="true">
                <use xlinkHref="/icons.svg#github-icon" />
              </svg>
              Sign in with GitHub
            </Button>
          </form>
        </div>
      </div>

      {/* <footer className={styles.globalFooter}>
        <div className={styles.copyright}>
          © 2026 CAROLINE FACILITY. AUTHENTICATION PROTOCOL ACTIVE.
        </div>
        <div className={styles.links}>
          <a href="#">Security</a>
          <a href="#">Terms</a>
          <a href="#">Privacy</a>
          <a href="#">Documentation</a>
        </div>
      </footer> */}
    </div>
  );
};
