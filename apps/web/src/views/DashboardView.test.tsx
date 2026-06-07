import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DashboardView } from './DashboardView';
import { AuthProvider } from '../hooks/useAuth';
import { ThemeProvider } from '../hooks/useTheme';
import { AudioDeviceProvider } from '../contexts/AudioDeviceContext';

describe('DashboardView', () => {
  function renderDashboard() {
    return render(
      <ThemeProvider>
        <AuthProvider>
          <AudioDeviceProvider>
            <MemoryRouter>
              <DashboardView />
            </MemoryRouter>
          </AudioDeviceProvider>
        </AuthProvider>
      </ThemeProvider>,
    );
  }

  it('renders the header with Dashboard label', async () => {
    renderDashboard();
    expect(await screen.findByText('Dashboard')).toBeDefined();
  });

  it('renders the "+ CREATE" button in the header', async () => {
    renderDashboard();
    expect(await screen.findByText('+ CREATE')).toBeDefined();
  });

  it('does not render a banner bar with "ACTIVE LOBBIES" h1', async () => {
    renderDashboard();
    expect(screen.queryByRole('heading', { name: /ACTIVE LOBBIES/i })).toBeNull();
  });

  it('renders the empty state message', async () => {
    renderDashboard();
    expect(await screen.findByText(/NO ACTIVE LOBBIES FOUND/)).toBeDefined();
  });
});
