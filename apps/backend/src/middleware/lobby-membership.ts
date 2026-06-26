import { Request, Response, NextFunction } from 'express';
import { LobbyRepository } from '../db/lobby.repository';
import { logger } from '@caroline/shared';

export function createLobbyMembershipMiddleware(lobbyRepository: LobbyRepository) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const lobbyId = req.params['id'] || req.params['lobbyId'];
    const user = req.user;

    if (!lobbyId) {
      res.status(400).json({ error: 'Missing lobby ID' });
      return;
    }

    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const isMember = await lobbyRepository.isMember(lobbyId, user.id);

    if (!isMember) {
      logger.warn('Non-member attempted lobby access', {
        lobbyId,
        userId: user.id,
        path: req.path,
        method: req.method,
      });
      res.status(403).json({ error: 'You are not a member of this lobby' });
      return;
    }

    next();
  };
}
