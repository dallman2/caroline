import { render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi, afterEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LobbyView } from './LobbyView';
import { AuthProvider } from '../hooks/useAuth';
import { ThemeProvider } from '../hooks/useTheme';
import { AudioDeviceProvider } from '../contexts/AudioDeviceContext';

// Mock the lobby store to be ready immediately
vi.mock('../hooks/tldraw/useLobbyStore', () => ({
  useLobbyStore: () => ({
    store: { listen: vi.fn(() => vi.fn()), mergeRemoteChanges: vi.fn() },
    status: 'ready',
    automergeRecords: [],
    syncService: {
      onEvent: vi.fn().mockReturnValue(vi.fn()),
    },
  }),
}));

afterEach(() => {
  const layer = document.getElementById('caroline-floating-layer');
  if (layer) layer.remove();
});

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
  expect(await screen.findByText(/^Participants/)).toBeInTheDocument();
  expect(screen.getByText(/Transcript/i)).toBeInTheDocument();
});

test('LobbyView wires control props to ParticipantsSidebar', async () => {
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

  await screen.findByText(/^Participants/);

  // MediaControls renders: mute and global mute buttons
  expect(await screen.findByLabelText('Mute')).toBeInTheDocument();
  expect(screen.getByLabelText('Mute All')).toBeInTheDocument();

  // VideoControls renders: video toggle (starts off since capture fails in jsdom)
  expect(screen.getByLabelText('Turn Video On')).toBeInTheDocument();

  // Language selector renders
  expect(screen.getByLabelText('Language')).toBeInTheDocument();
});

test('LobbyView does not render GlobalMuteBanner as standalone component', async () => {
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

  await screen.findByText(/^Participants/);

  // The old GlobalMuteBanner had a full-width banner — it should NOT be present
  // as a top-level banner in the lobby
  await waitFor(() => {
    // The class from the old banner should not be on any top-level element
    const rustBanners = document.querySelectorAll('[class*="aperture-rust/15"]');
    expect(rustBanners.length).toBe(0);
  });
});
