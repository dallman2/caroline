import './env';
import { logger } from '@caroline/shared';
import { initTracer } from '@caroline/shared/node';
import cors from 'cors';
import express from 'express';
import passport from 'passport';
import { AuthService } from './services/auth.service';
import { RedisService } from './services/redis.service';
import { SyncService } from './services/sync.service';
import { AutomergeService } from './services/automerge.service';
import { WebRtcService } from './services/webrtc.service';
import { SseService } from './services/sse.service';
import { MuteService } from './services/mute.service';
import { PresenceService } from './services/presence.service';
import { TranscriptionService } from './services/transcription.service';
import { createAuthRouter } from './routes/auth.routes';
import { createSyncRouter } from './routes/sync.routes';
import { createLobbyRouter } from './routes/lobby.routes';
import { createIngressRouter } from './routes/ingress.routes';
import { createWebRtcRouter } from './routes/webrtc.routes';
import { createTranscriptRouter } from './routes/transcript.routes';
import { createDistillerRouter } from './routes/distiller.routes';
import { createMuteRouter } from './routes/mute.routes';
import { createCanvasRoutes } from './routes/canvas.routes';
import { createDevRouter } from './routes/dev.routes';

// Initialize tracing
initTracer('caroline-backend');

export function createApp(
  authService = new AuthService(),
  redisService = new RedisService(),
  automergeService = new AutomergeService(),
  syncService = new SyncService(automergeService),
  webrtcService = new WebRtcService(),
  sseService = new SseService(),
  muteService = new MuteService(sseService)
) {
  const app = express();

  app.use(express.json());
  app.use(passport.initialize());

  const corsOrigins = process.env['CORS_ORIGINS']
    ? process.env['CORS_ORIGINS'].split(',').map(s => s.trim())
    : ['http://localhost:5050'];
  app.use(cors({
    origin: corsOrigins,
    credentials: true,
  }));

  // Initialize Transcription (Delegated to Audio Worker)
  new TranscriptionService(webrtcService, sseService);

  // Initialize Presence (tracks connected participants per lobby)
  const presenceService = new PresenceService(sseService);

  // Wire WebRtcService events to PresenceService
  webrtcService.on('transportcreated', ({ transportId, userId, lobbyId }) => {
    if (userId) presenceService.registerTransport(lobbyId, userId, transportId);
  });
  webrtcService.on('transportclosed', ({ transportId }) => {
    presenceService.removeTransport(transportId);
  });
  webrtcService.on('newproducer', ({ producer, lobbyId }) => {
    const userId = producer.appData['userId'] as string | undefined;
    if (userId) presenceService.registerProducer(producer.id, userId, lobbyId, producer.kind);
  });
  webrtcService.on('producerclosed', ({ producerId }) => {
    presenceService.unregisterProducer(producerId);
  });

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
  app.use('/api/v1/webrtc', createWebRtcRouter(webrtcService, authService));
  app.use('/api/v1/transcript', createTranscriptRouter(sseService, authService, redisService));
  app.use('/api/v1/internal/distiller', createDistillerRouter(syncService));
  app.use('/api/v1/canvas', createCanvasRoutes(syncService));
  app.use('/', createMuteRouter(muteService, authService));

  if (process.env['NODE_ENV'] !== 'production') {
    app.use('/api/v1/dev', createDevRouter());
  }

  app.get('/health', (req, res) => {
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'caroline-backend'
    });
  });

  // Global Error Handler
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const error = err instanceof Error ? err : new Error(String(err));
    logger.error('Unhandled application error', {
      error: {
        message: error.message,
        stack: error.stack,
      }
    });
    const status = err instanceof Error && 'status' in err ? (err as Error & { status: number }).status : 500;
    res.status(status).json({
      error: 'Internal Server Error',
      message: process.env['NODE_ENV'] === 'development' ? error.message : 'An unexpected error occurred'
    });
  });

  return app;
}

if (process.env['NODE_ENV'] !== 'test') {
  const port = process.env['PORT'] || 3000;
  
  const webrtcService = new WebRtcService();
  const app = createApp(
    undefined,
    undefined,
    undefined,
    undefined,
    webrtcService
  );
  
  webrtcService.init().then(() => {
    app.listen(port, () => {
      logger.info(`Caroline Backend listening on port ${port}`);
    });
  }).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Failed to initialize WebRtcService', { error: { message } });
    process.exit(1);
  });

  // Graceful shutdown
  process.on('SIGTERM', () => {
    logger.info('SIGTERM signal received: closing HTTP server');
    process.exit(0);
  });
}
