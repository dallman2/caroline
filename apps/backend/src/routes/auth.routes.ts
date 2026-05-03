import { Router, Request } from 'express';
import passport from 'passport';
import { AuthService } from '../services/auth.service';
import { User, logger } from '@caroline/shared';

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  const getFrontendUrl = (req: Request) => {
    // 1. Try to get from explicit origin query param (initial login hit)
    if (req.query.origin) {
      const detected = req.query.origin as string;
      logger.debug('Detected frontend URL from origin param', { detected });
      return detected;
    }

    // 2. Try to get from state (for OAuth callbacks returning from providers)
    if (req.query.state) {
      try {
        const decoded = Buffer.from(req.query.state as string, 'base64').toString();
        if (decoded.startsWith('http')) {
          logger.debug('Decoded frontend URL from state', { decoded });
          return decoded;
        }
      } catch (e) {
        logger.error('Failed to decode state for frontend URL', { error: e });
      }
    }

    // 3. Try to get from Referer (fallback for initial hits)
    const referer = req.headers.referer;
    if (referer) {
      try {
        const url = new URL(referer);
        const detected = `${url.protocol}//${url.host}`;
        logger.debug('Detected frontend URL from referer', { detected });
        return detected;
      } catch (e) {
        // ignore invalid referer
      }
    }

    // 4. Fallback
    return process.env.FRONTEND_URL || 'http://localhost:5050';
  };

  const getCallbackUrl = (req: Request, provider: string) => {
    // Check for explicit callback URLs in environment
    const envUrl = provider === 'google' 
      ? (process.env.BACKEND_GOOGLE_CALLBACK_URL || process.env.GOOGLE_CALLBACK_URL)
      : (process.env.BACKEND_GITHUB_CALLBACK_URL || process.env.GITHUB_CALLBACK_URL);
      
    if (envUrl && envUrl.startsWith('http')) {
      return envUrl;
    }

    // Otherwise, construct dynamically from request host
    const protocol = req.get('x-forwarded-proto') || req.protocol;
    const host = req.get('host');
    return `${protocol}://${host}/auth/${provider}/callback`;
  };

  // --- Google ---
  router.get('/google', (req, res, next) => {
    const frontendUrl = getFrontendUrl(req);
    const state = Buffer.from(frontendUrl).toString('base64');
    const callbackURL = getCallbackUrl(req, 'google');
    
    logger.debug('Initiating Google login', { callbackURL, frontendUrl });
    passport.authenticate('google', { scope: ['profile', 'email'], state, callbackURL })(req, res, next);
  });
  
  router.get('/google/callback', (req, res, next) => {
    const callbackURL = getCallbackUrl(req, 'google');
    passport.authenticate('google', { session: false, callbackURL })(req, res, next);
  }, (req, res) => {
    const frontendUrl = getFrontendUrl(req);
    const token = authService.generateToken(req.user as User);
    res.redirect(`${frontendUrl}/login?token=${token}`);
  });

  // --- GitHub ---
  router.get('/github', (req, res, next) => {
    const frontendUrl = getFrontendUrl(req);
    const state = Buffer.from(frontendUrl).toString('base64');
    const callbackURL = getCallbackUrl(req, 'github');

    logger.debug('Initiating GitHub login', { callbackURL, frontendUrl });
    passport.authenticate('github', { scope: ['user:email'], state, callbackURL })(req, res, next);
  });

  router.get('/github/callback', (req, res, next) => {
    const callbackURL = getCallbackUrl(req, 'github');
    passport.authenticate('github', { session: false, callbackURL })(req, res, next);
  }, (req, res) => {
    const frontendUrl = getFrontendUrl(req);
    const token = authService.generateToken(req.user as User);
    res.redirect(`${frontendUrl}/login?token=${token}`);
  });

  // --- Developer Mock Login ---
  router.get('/dev-login', async (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'Not allowed in production' });
    }

    const frontendUrl = getFrontendUrl(req);

    const mockProfile = {
      provider: 'dev',
      id: 'dev-user-123',
      emails: [{ value: 'dev@caroline.local' }],
      displayName: 'Developer',
      photos: [{ value: 'https://gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y' }]
    };

    const user = await authService.handleSSOCallback(mockProfile);
    const token = authService.generateToken(user);
    res.redirect(`${frontendUrl}/login?token=${token}`);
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
