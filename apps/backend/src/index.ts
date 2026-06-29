import './env';
import { logger, AppError } from '@caroline/shared';
import { initTracer } from '@caroline/shared/node';
import cors from 'cors';
import express from 'express';
import passport from 'passport';
import { AuthService } from './services/auth.service';
import { RedisService } from './services/redis.service';
import { SyncService } from './services/sync.service';
import { AutomergeService } from './services/automerge.service';
import { WebRtcService } from './services/webrtc.service';
import { MediasoupSupervisor } from './services/mediasoup-supervisor';
import { SseService } from './services/sse.service';
import { MuteService } from './services/mute.service';
import { PresenceService } from './services/presence.service';
import { TranscriptionService } from './services/transcription.service';
import { createAuthRouter } from './routes/auth.routes';
import { createSyncRouter } from './routes/sync.routes';
import { createLobbyRouter } from './routes/lobby.routes';
import { createIngressRouter } from './routes/ingress.routes';
import { createWebRtcRouter } from './routes/webrtc.routes';
import { createMuteRouter } from './routes/mute.routes';
import { createCanvasRoutes } from './routes/canvas.routes';
import { createToolCallRoutes } from './routes/tool-call.routes';
import { createDevRouter } from './routes/dev.routes';
import { DistillerWorkerService } from './services/distiller-worker.service';
import { correlationIdMiddleware } from './middleware/correlation-id';
import { register } from 'prom-client';
import { monitorEventLoopDelay } from 'perf_hooks';
import { eventLoopLagMs } from './metrics';

// Initialize tracing
initTracer('caroline-backend');

// Event-loop lag monitoring (prometheus)
const elHistogram = monitorEventLoopDelay({ resolution: 20 });
elHistogram.enable();
setInterval(() => {
  eventLoopLagMs.set(elHistogram.percentile(95) / 1e6);
}, 1000).unref();

export interface AppServices {
  app: express.Express;
  syncService: SyncService;
  automergeService: AutomergeService;
  transcriptionService: TranscriptionService;
}

export function createApp(
  authService = new AuthService(),
  redisService = new RedisService(),
  automergeService = new AutomergeService(),
  syncService?: SyncService,
  webrtcService?: WebRtcService,
  sseService?: SseService,
  muteService?: MuteService,
  mediasoupSupervisor?: MediasoupSupervisor,
): AppServices {
  const supervisor = mediasoupSupervisor || new MediasoupSupervisor();
  const autoService = automergeService || new AutomergeService();
  const sync = syncService || new SyncService(autoService);
  const webrtc = webrtcService || new WebRtcService(supervisor);
  const sse = sseService || new SseService(sync);
  const mute = muteService || new MuteService(sse);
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
  const transcriptionService = new TranscriptionService(webrtc, sse);

  // Wire maintenance lock for serializing compactMaster against persistDirtyDocs
  autoService.setMaintenanceLockProvider(
    (lobbyId: string) => sync.acquireMaintenanceLock(lobbyId)
  );

  // Initialize Presence (tracks connected participants per lobby)
  const presenceService = new PresenceService(sse);

  // Wire SyncService to PresenceService for SSE-lifetime join/leave broadcasting
  if (typeof sync.setPresenceService === 'function') {
    sync.setPresenceService(presenceService);
  }

  // Wire WebRtcService events to PresenceService
  webrtc.on('transportcreated', ({ transportId, userId, lobbyId }) => {
    if (userId) presenceService.registerTransport(lobbyId, userId, transportId);
  });
  webrtc.on('transportclosed', ({ transportId }) => {
    presenceService.removeTransport(transportId);
  });
  webrtc.on('newproducer', ({ producer, lobbyId }) => {
    const userId = producer.appData['userId'] as string | undefined;
    if (userId) presenceService.registerProducer(producer.id, userId, lobbyId, producer.kind);
  });
  webrtc.on('producerclosed', ({ producerId }) => {
    presenceService.unregisterProducer(producerId);
  });

  // Wire mediasoup worker restart → SSE client renegotiation
  webrtc.on('renegotiate', ({ lobbyIds, correlation_id }: { lobbyIds: string[]; correlation_id: string }) => {
    for (const lobbyId of lobbyIds) {
      sync.broadcastWebrtcRenegotiate(lobbyId, correlation_id);
    }
  });

  // Start background tasks
  autoService.startMaintenanceLoop();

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

  // Correlation ID middleware — sets AsyncLocalStorage context for all downstream handlers
  app.use(correlationIdMiddleware);

  // Routes
  app.use('/auth', createAuthRouter(authService));
  app.use('/api/v1/sync', createSyncRouter(sync, authService, redisService, undefined, presenceService));
  app.use('/api/v1/ingress', createIngressRouter(redisService, authService));

  // E2E stress-test harness: monotonic transcript entry count per lobby (Redis XLEN)
  // Must be before the lobby router to avoid route interception
  app.get('/api/v1/lobby/:id/transcript-count', async (req, res) => {
    try {
      const count = await transcriptionService.getTranscriptCount(req.params['id'] || '');
      res.json({ count });
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      logger.error('Failed to get transcript count', { error: { message: error.message }, lobbyId: req.params['id'] });
      res.status(500).json({ error: 'Failed to get transcript count' });
    }
  });

  app.use('/api/v1/lobby', createLobbyRouter(redisService, autoService, authService, sync));
  app.use('/api/v1/webrtc', createWebRtcRouter(webrtc, authService, undefined,
    (lobbyId: string) => transcriptionService.getConsumerStatsForLobby(lobbyId)));
  app.use('/api/v1/canvas', createCanvasRoutes(sync, authService));
  app.use('/api/v1/tool-call', createToolCallRoutes(sync, authService));
  app.use('/', createMuteRouter(mute, authService));

  if (process.env['NODE_ENV'] !== 'production') {
    app.use('/api/v1/dev', createDevRouter());
  }

  app.get('/health', (req, res) => {
    const mediasoupStatus = supervisor.getHealth();
    const overallStatus = mediasoupStatus === 'degraded' ? 'degraded' : 'healthy';
    res.status(overallStatus === 'degraded' ? 503 : 200).json({
      status: overallStatus,
      mediasoup: mediasoupStatus,
      timestamp: new Date().toISOString(),
      service: 'caroline-backend'
    });
  });

  app.get('/metrics', async (req, res) => {
    try {
      res.set('Content-Type', register.contentType);
      res.end(await register.metrics());
    } catch (err) {
      res.status(500).end(String(err));
    }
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
    const status = err instanceof AppError
      ? err.status
      : err instanceof Error && 'status' in err
        ? (err as Error & { status: number }).status
        : 500;
    res.status(status).json({
      error: 'Internal Server Error',
      message: process.env['NODE_ENV'] === 'development' ? error.message : 'An unexpected error occurred'
    });
  });

  return { app, syncService: sync, automergeService: autoService, transcriptionService };
}

if (process.env['NODE_ENV'] !== 'test') {
  const port = process.env['PORT'] || 3000;
  
  const redisService = new RedisService();
  const supervisor = new MediasoupSupervisor();
  const webrtcService = new WebRtcService(supervisor);
  const { app, syncService, transcriptionService } = createApp(
    undefined,
    redisService,
    undefined,
    undefined,
    webrtcService,
    undefined,
    undefined,
    supervisor
  );
  
  let server: ReturnType<typeof app.listen> | null = null;
  let distillerWorker: DistillerWorkerService | null = null;

  // In-process distiller — always-on (no feature flag; D4 MIGRATE executed)
  distillerWorker = new DistillerWorkerService(redisService, syncService);
  distillerWorker.start();

  supervisor.init().then(() => {
    server = app.listen(port, () => {
      logger.info(`Caroline Backend listening on port ${port}`);
    });
  }).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Failed to initialize mediasoup supervisor', { error: { message } });
    process.exit(1);
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info(`${signal} signal received: shutting down`, { signal });
    
    // Stop in-process distiller first (prevents new mutations during flush)
    if (distillerWorker) {
      distillerWorker.stop();
    }

    // Stop accepting new connections
    if (server) {
      server.close();
    }

    // Stop active transcriptions before flushing state
    try {
      await transcriptionService.stopAllPipelines();
    } catch (err) {
      logger.error('Failed to stop transcription pipelines during shutdown', {
        error: { message: err instanceof Error ? err.message : String(err) }
      });
    }

    // Flush dirty docs one final time with a 5s timeout
    try {
      const flushPromise = syncService.shutdown();
      const timeoutPromise = new Promise<number>((_, reject) =>
        setTimeout(() => reject(new Error('persistDirtyDocs timed out after 5s')), 5000)
      );
      const flushed = await Promise.race([flushPromise, timeoutPromise]);
      logger.info('Final persistDirtyDocs flush complete', { flushedDocCount: flushed });
    } catch (err) {
      logger.error('Final persistDirtyDocs flush failed or timed out', {
        error: { message: err instanceof Error ? err.message : String(err) }
      });
    }

    // Shut down mediasoup supervisor
    try {
      await supervisor.shutdown();
    } catch { /* best-effort */ }

    // Close Redis connection
    try {
      await redisService.close();
    } catch { /* best-effort */ }

    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}