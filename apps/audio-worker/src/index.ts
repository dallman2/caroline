import './env';
import express from 'express';
import { logger } from '@caroline/shared';
import { initTracer } from '@caroline/shared/node';
import { TranscriptionManager } from './TranscriptionManager';
import { AssemblyAIProvider } from './AssemblyAIProvider';
import { register } from 'prom-client';

// Initialize tracing
initTracer('caroline-audio-worker');

const app = express();
app.use(express.json());

const PORT = process.env['AUDIO_WORKER_PORT'] || 4060;

let transcriptionManager: TranscriptionManager;

async function init() {
  // Initialize Transcription Manager
  const transcriptionProvider = new AssemblyAIProvider(process.env['ASSEMBLYAI_API_KEY'] || '');
  transcriptionManager = new TranscriptionManager(transcriptionProvider);

  // Health check
  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  // Metrics endpoint
  app.get('/metrics', async (req, res) => {
    try {
      res.set('Content-Type', register.contentType);
      res.end(await register.metrics());
    } catch (err) {
      res.status(500).end(err);
    }
  });

  // Start transcription for a producer
  app.post('/transcribe/start', async (req, res) => {
    try {
      const { lobbyId, producerId, participantId, rtpParameters } = req.body;
      
      const transportInfo = await transcriptionManager.startTranscription(
        lobbyId, 
        producerId, 
        participantId, 
        rtpParameters
      );
      
      res.json(transportInfo);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to start transcription', { error: { message } });
      res.status(500).json({ error: message });
    }
  });

  // Stop transcription for a producer
  app.post('/transcribe/stop', async (req, res) => {
    try {
      const { producerId } = req.body;
      await transcriptionManager.stopTranscription(producerId);
      res.json({ success: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  });

  app.listen(PORT, () => {
    logger.info(`Audio Worker listening on port ${PORT}`);
  });
}

init().catch(err => {
  logger.error('Failed to initialize Audio Worker', { error: { message: err.message } });
  process.exit(1);
});

// Graceful shutdown
const shutdown = async (signal: string) => {
  logger.info(`${signal} signal received: shutting down`, { signal });
  if (transcriptionManager) {
    await transcriptionManager.shutdown();
  }
  process.exit(0);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
