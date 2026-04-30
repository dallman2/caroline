import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LobbyView } from './LobbyView';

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

test('renders LobbyView and shows lobby ID', async () => {
  render(
    <MemoryRouter initialEntries={['/lobby/test-lobby']}>
      <Routes>
        <Route path="/lobby/:id" element={<LobbyView />} />
      </Routes>
    </MemoryRouter>
  );
  
  // Should show the lobby ID
  expect(await screen.findByText(/Lobby: test-lobby/i)).toBeInTheDocument();
});
