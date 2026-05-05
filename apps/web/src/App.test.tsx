import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import App from './App';

// Mock the services to avoid network calls
vi.mock('./services/auth.service', () => ({
  AuthService: {
    getLoginUrl: vi.fn((provider) => `http://localhost:3000/auth/${provider}`),
    getCurrentUser: vi.fn(async () => null),
    setToken: vi.fn(),
    getToken: vi.fn(() => null),
    removeToken: vi.fn(),
  }
}));

vi.mock('./views/ParticleBackground', () => ({
  ParticleBackground: () => <div data-testid="particle-background" />
}));

test('renders App and shows login by default', async () => {
  render(<App />);
  
  // The login view should be visible because ProtectedRoute redirects to /login
  expect(await screen.findByText(/Caroline/i)).toBeInTheDocument();
  expect(screen.getByTestId('particle-background')).toBeInTheDocument();
});
