import { render, screen, fireEvent } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { LoginView } from './LoginView';
import { AuthProvider } from '../hooks/useAuth';
import { AuthService } from '../services/auth.service';

vi.mock('../services/auth.service', () => ({
  AuthService: {
    getLoginUrl: vi.fn((provider) => `http://localhost:3000/auth/${provider}`),
    getCurrentUser: vi.fn(async () => null),
    setToken: vi.fn(),
    getToken: vi.fn(() => null),
    removeToken: vi.fn(),
  }
}));

test('renders LoginView and handles login redirect', () => {
  // Need to mock window.location.href
  const originalLocation = window.location;
  delete (window as any).location;
  window.location = { ...originalLocation, href: '' } as any;

  render(
    <AuthProvider>
      <BrowserRouter>
        <LoginView />
      </BrowserRouter>
    </AuthProvider>
  );
  
  expect(screen.getByText(/AUTHENTICATION_REQUIRED/i)).toBeInTheDocument();
  
  const devButton = screen.getByText(/Developer Access/i);
  fireEvent.click(devButton);
  expect(window.location.href).toContain('/auth/dev-login');

  const googleButton = screen.getByText(/Sign in with Google/i);
  fireEvent.click(googleButton);
  expect(AuthService.getLoginUrl).toHaveBeenCalledWith('google');
  
  (window as any).location = originalLocation;
});
