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
    render(<LobbyCard lobby={mockLobby} onJoin={vi.fn()} onDeleteRequest={vi.fn()} />);
    expect(screen.getByText('Test Lobby')).toBeDefined();
    expect(screen.getByText('test')).toBeDefined();
  });

  it('calls onJoin when clicked', () => {
    const onJoin = vi.fn();
    render(<LobbyCard lobby={mockLobby} onJoin={onJoin} onDeleteRequest={vi.fn()} />);
    screen.getByText('JOIN SESSION').click();
    expect(onJoin).toHaveBeenCalledWith('test-id-123');
  });

  it('calls onDeleteRequest when delete button is clicked', () => {
    const onDeleteRequest = vi.fn();
    render(<LobbyCard lobby={mockLobby} onJoin={vi.fn()} onDeleteRequest={onDeleteRequest} />);
    screen.getByText('DELETE').click();
    expect(onDeleteRequest).toHaveBeenCalledWith('test-id-123');
  });
});
