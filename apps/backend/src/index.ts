import './env';
import { initTracer, logger } from '@caroline/shared';
import express from 'express';
import passport from 'passport';
import { AuthService } from './services/auth.service';
import { RedisService } from './services/redis.service';
import { SyncService } from './services/sync.service';
import { AutomergeService } from './services/automerge.service';
import { createAuthRouter } from './routes/auth.routes';
import { createSyncRouter } from './routes/sync.routes';
import { createLobbyRouter } from './routes/lobby.routes';
import { createIngressRouter } from './routes/ingress.routes';
import { createAuthMiddleware } from './middleware/auth.middleware';

// Initialize tracing
initTracer('caroline-backend');

export function createApp(
  authService = new AuthService(),
  redisService = new RedisService(),
  automergeService = new AutomergeService(),
  syncService = new SyncService(automergeService)
) {
  const app = express();

  app.use(express.json());
  app.use(passport.initialize());

  // Start background tasks
  automergeService.startMaintenanceLoop();

  // Request logging middleware
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      logger.info(`${req.method} ${req.url} ${res.statusCode}`, {
        extra: {
          method: req.method,
          url: req.url,
          status: res.statusCode,
          duration: `${duration}ms`,
          userAgent: req.headers['user-agent'],
        }
      });
    });
    next();
  });

  // Routes
  app.use('/auth', createAuthRouter(authService));
  app.use('/api/v1/sync', createSyncRouter(syncService, authService));
  app.use('/api/v1/ingress', createIngressRouter(redisService, authService));
  app.use('/api/v1/lobby', createLobbyRouter(redisService, automergeService, authService, syncService));

  app.get('/health', (req, res) => {
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'caroline-backend'
    });
  });

  // Global Error Handler
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.error('Unhandled application error', { 
      error: {
        message: err.message,
        stack: err.stack,
        ...err
      }
    });

    res.status(err.status || 500).json({
      error: 'Internal Server Error',
      message: process.env.NODE_ENV === 'development' ? err.message : 'An unexpected error occurred'
    });
  });

  return app;
}

if (process.env.NODE_ENV !== 'test') {
  const port = process.env.PORT || 3000;
  const app = createApp();
  
  app.listen(port, () => {
    logger.info(`Caroline Backend listening on port ${port}`);
  });

  // Graceful shutdown
  process.on('SIGTERM', () => {
    logger.info('SIGTERM signal received: closing HTTP server');
    process.exit(0);
  });
}
