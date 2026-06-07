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
    <div className={`${styles.container} min-h-screen flex flex-col items-center justify-center bg-aperture-black p-5 relative overflow-hidden`}>
      <ParticleBackground />
      <div className="relative z-10 w-full max-w-[27.5rem] bg-bg border border-border p-10 shadow-lg flex flex-col gap-8">
        <div className="text-center">
          <h1 className="text-5xl m-0 mb-2 leading-tight pt-[0.1em] pb-[0.1em] -tracking-[0.02em] font-bold bg-gradient-to-br from-primary to-accent bg-clip-text text-transparent">Caroline</h1>
        </div>

        <div className="flex flex-col gap-3">
          <form
            data-toolname="authenticate"
            data-tooldescription="Authenticate with Caroline via OAuth. Supply authprovider (google or github)."
            onSubmit={(e) => e.preventDefault()}
          >
            <input type="hidden" name="authprovider" value="google" data-toolparamdescription="OAuth provider (google or github)" />
            <Button
              type="submit"
              variant="outline"
              className="w-full h-12 flex items-center justify-center gap-3"
              onClick={() => handleLogin('google')}
            >
              <svg className="w-5 h-5" aria-hidden="true">
                <use xlinkHref="/icons.svg#google-icon" />
              </svg>
              Sign in with Google
            </Button>
          </form>

          <form
            data-toolname="authenticate"
            data-tooldescription="Authenticate with Caroline via OAuth. Supply authprovider (google or github)."
            data-toolautosubmit
            onSubmit={(e) => {
              e.preventDefault();
              handleLogin('github');
            }}
          >
            <input type="hidden" name="authprovider" value="github" data-toolparamdescription="OAuth provider (google or github)" />
            <Button
              type="submit"
              variant="outline"
              className="w-full h-12 flex items-center justify-center gap-3"
              onClick={() => handleLogin('github')}
            >
              <svg className="w-5 h-5" aria-hidden="true">
                <use xlinkHref="/icons.svg#github-icon" />
              </svg>
              Sign in with GitHub
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};
