import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { logger, User as SharedUser } from '@caroline/shared';

// Align with Passport's 'User' type but use our shared interface
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
     
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface User extends SharedUser {}
  }
}

export function createAuthMiddleware(authService: AuthService) {
  return (req: Request, res: Response, next: NextFunction) => {
    let token: string | undefined;

    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.query.token) {
      token = req.query.token as string;
    }

    if (!token) {
      return res.status(401).json({ error: 'Missing or invalid token' });
    }

    try {
      const payload = authService.verifyToken(token);
      
      // We manually populate the user object from the token payload.
      // In a more robust system, we might fetch the full user from the repo here.
      req.user = {
        id: payload.sub,
        email: payload.email,
      } as SharedUser; 

      next();
    } catch (error) {
      logger.warn('Failed to verify JWT', { error: error as Error });
      return res.status(401).json({ error: 'Invalid token' });
    }
  };
}
