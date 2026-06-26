import { vi } from 'vitest';

vi.mock('../db/lobby.repository', () => {
  const LobbyRepository = vi.fn();
  LobbyRepository.prototype.findById = vi.fn().mockResolvedValue(null);
  LobbyRepository.prototype.isMember = vi.fn().mockResolvedValue(true);
  LobbyRepository.prototype.findAll = vi.fn().mockResolvedValue([]);
  LobbyRepository.prototype.create = vi.fn().mockResolvedValue({ id: 'test-lobby', name: 'Test', creatorId: 'user-123' });
  LobbyRepository.prototype.countByCreator = vi.fn().mockResolvedValue(0);
  LobbyRepository.prototype.update = vi.fn().mockResolvedValue(undefined);
  LobbyRepository.prototype.delete = vi.fn().mockResolvedValue(undefined);
  LobbyRepository.prototype.findByMember = vi.fn().mockResolvedValue([]);
  return { LobbyRepository };
});
