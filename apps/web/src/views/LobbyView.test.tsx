import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LobbyView } from './LobbyView';
import { AuthProvider } from '../hooks/useAuth';
import { ThemeProvider } from '../hooks/useTheme';
import { AudioDeviceProvider } from '../contexts/AudioDeviceContext';

// Mock the lobby store to be ready immediately
vi.mock('../hooks/tldraw/useLobbyStore', () => ({
  useLobbyStore: () => ({ store: { listen: vi.fn(() => vi.fn()), mergeRemoteChanges: vi.fn() }, status: 'ready' }),
}));

test('renders LobbyView and shows atmospheric elements', async () => {
  render(
    <ThemeProvider>
      <AuthProvider>
        <AudioDeviceProvider>
          <MemoryRouter initialEntries={['/lobby/test-lobby-id']}>
            <Routes>
              <Route path="/lobby/:id" element={<LobbyView />} />
            </Routes>
          </MemoryRouter>
        </AudioDeviceProvider>
      </AuthProvider>
    </ThemeProvider>
  );
  
  // Should show atmospheric headers
  expect(await screen.findByText(/FACILITY_STATUS/i)).toBeInTheDocument();
  expect(screen.getByText(/RECORDS/i)).toBeInTheDocument();
});
