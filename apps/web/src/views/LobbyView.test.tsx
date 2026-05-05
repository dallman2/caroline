import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LobbyView } from './LobbyView';
import { AuthProvider } from '../hooks/useAuth';
import { ThemeProvider } from '../hooks/useTheme';

// Mock the sync service
vi.mock('../services/sync.service', () => {
  return {
    AutomergeSyncService: vi.fn().mockImplementation(function() {
      return {
        connect: vi.fn(),
        disconnect: vi.fn(),
        subscribe: vi.fn((cb) => {
          // Immediately notify with empty doc
          cb({ records: {} });
          return vi.fn();
        }),
        change: vi.fn(),
      };
    }),
  };
});

// Mock getUserMedia
Object.defineProperty(global.navigator, 'mediaDevices', {
  value: {
    getUserMedia: vi.fn().mockResolvedValue({}),
  },
  writable: true,
});

test('renders LobbyView and shows atmospheric elements', async () => {
  render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={['/lobby/test-lobby-id']}>
          <Routes>
            <Route path="/lobby/:id" element={<LobbyView />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>
  );
  
  // Should show atmospheric headers
  expect(await screen.findByText(/FACILITY_STATUS/i)).toBeInTheDocument();
  expect(screen.getByText(/RECORDS/i)).toBeInTheDocument();
});
