import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Header } from '../Header';
import { AuthProvider } from '../../hooks/useAuth';
import { ThemeProvider } from '../../hooks/useTheme';
import { AudioDeviceProvider } from '../../contexts/AudioDeviceContext';

describe('Header', () => {
  function renderHeader(props: { currentPage?: string; onCreateLobby?: () => void } = {}) {
    return render(
      <ThemeProvider>
        <AuthProvider>
          <AudioDeviceProvider>
            <MemoryRouter>
              <Header {...props} />
            </MemoryRouter>
          </AudioDeviceProvider>
        </AuthProvider>
      </ThemeProvider>,
    );
  }

  it('renders the Caroline logo as a link to /', () => {
    renderHeader();
    const logo = screen.getByText('CAROLINE');
    expect(logo).toBeDefined();
    expect(logo.closest('a')?.getAttribute('href')).toBe('/');
  });

  it('shows currentPage text in center when provided', () => {
    renderHeader({ currentPage: 'Dashboard' });
    expect(screen.getByText('Dashboard')).toBeDefined();
  });

  it('shows board ID when currentPage has Board prefix', () => {
    renderHeader({ currentPage: 'Board: abc123' });
    expect(screen.getByText('Board: abc123')).toBeDefined();
  });

  it('shows "+ CREATE" button when onCreateLobby is provided', () => {
    renderHeader({ currentPage: 'Dashboard', onCreateLobby: () => {} });
    expect(screen.getByText('+ CREATE')).toBeDefined();
  });

  it('does not show "+ CREATE" button when onCreateLobby is absent', () => {
    renderHeader({ currentPage: 'Board: abc123' });
    expect(screen.queryByText('+ CREATE')).toBeNull();
  });

  it('does not have a "Dashboard" nav link', () => {
    renderHeader({ currentPage: 'Dashboard' });
    const links = screen.getAllByRole('link');
    const dashboardLinks = links.filter(
      (l) => l.textContent === 'Dashboard' && l.getAttribute('href') === '/',
    );
    expect(dashboardLinks.length).toBe(0);
  });

  it('calls onCreateLobby when "+ CREATE" button is clicked', () => {
    let called = false;
    renderHeader({ currentPage: 'Dashboard', onCreateLobby: () => { called = true; } });
    fireEvent.click(screen.getByText('+ CREATE'));
    expect(called).toBe(true);
  });

  it('renders user display name', () => {
    renderHeader();
    expect(screen.getByText('User')).toBeDefined();
  });

  it('renders version text', () => {
    renderHeader();
    expect(screen.getByText('v1.0')).toBeDefined();
  });
});
