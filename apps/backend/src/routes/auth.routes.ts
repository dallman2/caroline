import { Router } from 'express';
import passport from 'passport';
import { AuthService } from '../services/auth.service';
import { User } from '@caroline/shared';

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  // --- Google ---
  router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'] }));
  
  router.get('/google/callback', 
    passport.authenticate('google', { session: false }),
    (req, res) => {
      const token = authService.generateToken(req.user as User);
      // Redirect to frontend with token in query param for v1 simplicity
      res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5050'}/login?token=${token}`);
    }
  );

  // --- GitHub ---
  router.get('/github', passport.authenticate('github', { scope: ['user:email'] }));

  router.get('/github/callback',
    passport.authenticate('github', { session: false }),
    (req, res) => {
      const token = authService.generateToken(req.user as User);
      res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5050'}/login?token=${token}`);
    }
  );

  // --- Developer Mock Login ---
  router.get('/dev-login', async (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'Not allowed in production' });
    }

    const mockProfile = {
      provider: 'dev',
      id: 'dev-user-123',
      emails: [{ value: 'dev@caroline.local' }],
      displayName: 'Developer',
      photos: [{ value: 'https://gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y' }]
    };

    const user = await authService.handleSSOCallback(mockProfile);
    const token = authService.generateToken(user);
    res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5050'}/login?token=${token}`);
  });

  router.get('/me', async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'No token provided' });

    const token = authHeader.split(' ')[1];
    try {
      const payload = authService.verifyToken(token);
      const user = await authService.getUserById(payload.sub);
      if (!user) return res.status(404).json({ error: 'User not found' });
      res.json(user);
    } catch (error) {
      res.status(401).json({ error: 'Invalid token' });
    }
  });

  return router;
}
