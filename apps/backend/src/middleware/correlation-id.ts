import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { runWithCorrelation, setCorrelationField } from '@caroline/shared/node';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      correlationId?: string;
    }
  }
}

export function correlationIdMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const correlationId = (req.headers['x-correlation-id'] as string) || uuidv4();
  req.correlationId = correlationId;

  const userId = req.user?.id;

  runWithCorrelation({ correlationId, userId }, () => {
    next();
  });
}

export function setRequestLobbyId(lobbyId: string): void {
  setCorrelationField('lobbyId', lobbyId);
}
