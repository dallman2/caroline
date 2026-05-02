import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LobbyCard } from '../LobbyCard';

describe('LobbyCard', () => {
  const mockLobby = {
    id: 'test-id-123',
    name: 'Test Lobby',
    createdAt: new Date().toISOString()
  };

  it('renders lobby name and formatted ID', () => {
    render(<LobbyCard lobby={mockLobby} onJoin={vi.fn()} />);
    expect(screen.getByText('Test Lobby')).toBeDefined();
    expect(screen.getByText('TEST')).toBeDefined();
  });

  it('calls onJoin when clicked', () => {
    const onJoin = vi.fn();
    render(<LobbyCard lobby={mockLobby} onJoin={onJoin} />);
    screen.getByText('JOIN_SESSION').click();
    expect(onJoin).toHaveBeenCalledWith('test-id-123');
  });
});
