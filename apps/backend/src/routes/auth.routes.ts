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
      res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}?token=${token}`);
    }
  );

  // --- GitHub ---
  router.get('/github', passport.authenticate('github', { scope: ['user:email'] }));

  router.get('/github/callback',
    passport.authenticate('github', { session: false }),
    (req, res) => {
      const token = authService.generateToken(req.user as User);
      res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}?token=${token}`);
    }
  );

  return router;
}
