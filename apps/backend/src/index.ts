import { initTracer, logger } from '@caroline/shared';
import express from 'express';
import passport from 'passport';
import { AuthService } from './services/auth.service';
import { RedisService } from './services/redis.service';
import { SyncService } from './services/sync.service';
import { createAuthRouter } from './routes/auth.routes';
import { createSyncRouter } from './routes/sync.routes';
import { createAuthMiddleware } from './middleware/auth.middleware';

// Initialize tracing
initTracer('caroline-backend');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(passport.initialize());

const authService = new AuthService();
const redisService = new RedisService();
const syncService = new SyncService();
const authMiddleware = createAuthMiddleware(authService);

// Request logging middleware
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.url}`, {
    extra: {
      method: req.method,
      url: req.url,
      userAgent: req.headers['user-agent'],
    }
  });
  next();
});

// Routes
app.use('/auth', createAuthRouter(authService));
app.use('/api/v1/sync', createSyncRouter(syncService, authService));

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'caroline-backend'
  });
});

// Lobby metadata stream 
app.post('/api/v1/lobby/:id/stream', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const metadata = req.body;

  try {
    await redisService.appendToStream(id, {
      ...metadata,
      userId: req.user!.id,
      lobbyId: id,
      timestamp: metadata.timestamp || new Date().toISOString()
    });

    res.status(202).json({ status: 'accepted', lobby_id: id });
  } catch (error) {
    logger.error('Failed to append to ambient buffer', { 
      error: error as Error,
      lobby_id: id 
    });
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.listen(port, () => {
  logger.info(`Caroline Backend listening on port ${port}`);
});
