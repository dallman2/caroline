import { WebRtcService } from './webrtc.service';
import { SseService } from './sse.service';
import { logger } from '@caroline/shared';
import Redis from 'ioredis';
import * as mediasoup from 'mediasoup';
import { createInternalClient } from './api.client';
import * as dns from 'node:dns/promises';

interface RedisUtterance {
  text: string;
  confidence: number;
  participantId: string;
  speaker: string;
  lobbyId: string;
  timestamp: number;
  isFinal: boolean;
}

export class TranscriptionService {
  private redis: Redis;
  private workerClient: ReturnType<typeof createInternalClient>;
  private activePipelines: Map<string, string> = new Map();

  constructor(
    private webrtcService: WebRtcService,
    private sseService: SseService
  ) {
    logger.info('Initializing TranscriptionService...');
    const audioWorkerUrl = process.env['AUDIO_WORKER_URL'] || 'http://localhost:4060';
    this.workerClient = createInternalClient(audioWorkerUrl);
    this.redis = new Redis(process.env['REDIS_URL'] || 'redis://localhost:6379');

    // Subscribe to transcription utterances from the audio worker
    const sub = new Redis(process.env['REDIS_URL'] || 'redis://localhost:6379');
    sub.on('error', (err) => logger.error('Redis subscription error in TranscriptionService', { error: err }));
    
    void sub.subscribe('transcription:utterance');
    sub.on('message', (channel, message) => {
      if (channel === 'transcription:utterance') {
        try {
          const u = JSON.parse(message) as RedisUtterance;
          logger.debug('Received utterance from Redis', { lobbyId: u.lobbyId, textLength: u.text.length });
          this.sseService.broadcastUtterance(u.lobbyId, {
            text: u.text,
            isFinal: u.isFinal,
            confidence: u.confidence,
            participantId: u.participantId,
            speaker: u.speaker || u.participantId,
            timestamp: String(u.timestamp),
            tier: 'cloud-provider',
            mode: 'per-mic',
          });
        } catch (e) {
          logger.error('Failed to process utterance from Redis', { error: e as Error, message });
        }
      }
    });

    this.webrtcService.on('newproducer', ({ producer, lobbyId }) => {
      if (producer.kind === 'audio') {
        this.handleAudioProducer(producer, lobbyId).catch(err => {
            const error = err as Error;
            logger.error('Error in handleAudioProducer delegation', { error: { message: error.message }, lobbyId, producerId: producer.id });
        });
      }
    });
  }

  private async handleAudioProducer(producer: mediasoup.types.Producer, lobbyId: string) {
    try {
      const appData = producer.appData as Record<string, unknown>;
      const rawUserId = appData['userId'];
      const participantId: string = (typeof rawUserId === 'string' && rawUserId.length > 0)
        ? rawUserId
        : producer.id;
      if (typeof rawUserId !== 'string' || rawUserId.length === 0) {
        logger.warn('participantId fallback to producer.id — appData[\'userId\'] missing or invalid', {
          extra: { producerId: producer.id, lobbyId, rawUserId },
        });
      }

      const pipelineKey = `${lobbyId}:${participantId}`;
      const existingProducerId = this.activePipelines.get(pipelineKey);
      if (existingProducerId && existingProducerId !== producer.id) {
        logger.info('Replacing existing transcription pipeline for user', {
          extra: { participantId, lobbyId, oldProducerId: existingProducerId, newProducerId: producer.id },
        });
        void this.workerClient('/transcribe/stop', {
          method: 'POST',
          params: {},
          body: { producerId: existingProducerId },
        }).catch(err => {
          logger.error('Failed to stop old transcription pipeline during replacement', {
            error: { message: err instanceof Error ? err.message : String(err) },
            extra: { oldProducerId: existingProducerId },
          });
        });
        this.activePipelines.delete(pipelineKey);
      }

      this.activePipelines.set(pipelineKey, producer.id);
      
      logger.info(`Notifying Audio Worker to start transcription`, { 
        extra: { producerId: producer.id, lobbyId, participantId } 
      });

      // Tell audio worker to start and get its listening port
      const response = await this.workerClient('/transcribe/start', {
        method: 'POST',
        params: {},
        body: {
          lobbyId,
          producerId: producer.id,
          participantId,
          rtpParameters: producer.rtpParameters
        }
      }) as { ip: string; port: number };

      const { ip, port } = response;
      logger.debug('Audio worker responded with transport info', { workerIp: ip, workerPort: port, producerId: producer.id });

      // Force-resume the producer in case the frontend paused it immediately after creation.
      // The consumer must be created while the producer is active so mediasoup properly
      // establishes the producer→consumer RTP pipeline. If the producer is paused at
      // consumer creation time, mediasoup may never deliver the resume event to the consumer.
      if (producer.paused) {
        logger.info('Resuming paused producer before creating consumer', {
          extra: { producerId: producer.id }
        });
        await producer.resume();
      }

      // Create a PlainTransport on OUR side to pipe the media to the worker
      const router = await this.webrtcService.getOrCreateRouter(lobbyId);
      const transport = await router.createPlainTransport({
        listenIp: { ip: '0.0.0.0' },
        rtcpMux: true,
        comedia: false,
      });

      let resolvedIp = ip;
      if (ip !== '127.0.0.1' && ip !== 'localhost') {
        try {
          const lookup = await dns.lookup(ip);
          resolvedIp = lookup.address;
          logger.debug(`Resolved audio-worker hostname ${ip} to ${resolvedIp}`);
        } catch (err) {
          const error = err as Error;
          logger.error(`Failed to resolve ${ip}, using as is`, { error: { message: error.message } });
        }
      }

      // Connect to the Audio Worker's UDP port
      logger.info(`Connecting PlainTransport to worker`, { ip: resolvedIp, port, transportId: transport.id });
      await transport.connect({
        ip: resolvedIp,
        port,
      });

      // Consume the producer and pipe it to the PlainTransport
      const consumer = await transport.consume({
        producerId: producer.id,
        rtpCapabilities: router.rtpCapabilities,
      });

      logger.info(`Created consumer for audio producer`, {
        extra: {
          consumerId: consumer.id,
          producerId: producer.id,
          kind: consumer.kind,
          type: consumer.type,
          paused: consumer.paused,
        }
      });
      
      // Ensure the consumer is actively flowing
      if (consumer.paused) {
        await consumer.resume();
      }
      
      consumer.on('transportclose', () => {
        logger.info(`Consumer transport closed`, { extra: { consumerId: consumer.id } });
      });
      
      consumer.on('producerclose', () => {
        logger.info(`Consumer producer closed`, { extra: { consumerId: consumer.id } });
        transport.close();
      });
      
      consumer.on('producerpause', () => {
         logger.info(`Consumer producer paused`, { extra: { consumerId: consumer.id } });
      });
      
      consumer.on('producerresume', () => {
         logger.info(`Consumer producer resumed`, { extra: { consumerId: consumer.id } });
      });

      // Detect when RTP data starts flowing through the PlainTransport
      let rtpFlowing = false;
      const flowCheck = setTimeout(() => {
        if (!rtpFlowing) {
          logger.warn('No RTP data flowing through PlainTransport consumer after 5s', {
            extra: { consumerId: consumer.id, producerId: producer.id }
          });
        }
      }, 5000);
      consumer.on('rtp', () => {
        if (!rtpFlowing) {
          rtpFlowing = true;
          clearTimeout(flowCheck);
          logger.info('RTP data now flowing through PlainTransport', {
            extra: { consumerId: consumer.id, producerId: producer.id }
          });
        }
      });

      producer.on('@close', () => {
        logger.info('Producer closed, notifying audio worker', { producerId: producer.id });
        void this.workerClient('/transcribe/stop', {
          method: 'POST',
          params: {},
          body: {
            producerId: producer.id
          }
        }).catch(err => {
          const error = err as Error;
          logger.error('Failed to notify Audio Worker to stop transcription', { error: { message: error.message } });
        });
        if (this.activePipelines.get(pipelineKey) === producer.id) {
          this.activePipelines.delete(pipelineKey);
        }
        transport.close();
      });

      logger.info(`Audio producer ${producer.id} piped to worker at ${resolvedIp}:${port}`);

    } catch (err) {
      const error = err as Error;
      logger.error('Error handling audio producer for transcription delegation', {
        error: { message: error.message },
        extra: { producerId: producer.id, lobbyId }
      });
      // Clean up the audio worker session that was already started
      void this.workerClient('/transcribe/stop', {
        method: 'POST',
        params: {},
        body: { producerId: producer.id }
      }).catch(stopErr => {
        logger.error('Failed to clean up audio worker after pipe setup failure', {
          error: { message: stopErr instanceof Error ? stopErr.message : String(stopErr) },
          extra: { producerId: producer.id }
        });
      });
    }
  }

  /**
   * Stops all active transcription pipelines (called during graceful shutdown).
   */
  async stopAllPipelines(): Promise<void> {
    const pipelines = Array.from(this.activePipelines.entries());
    logger.info('Stopping all active transcription pipelines', { count: pipelines.length });

    const stops = pipelines.map(async ([key, producerId]) => {
      try {
        await this.workerClient('/transcribe/stop', {
          method: 'POST',
          params: {},
          body: { producerId },
        });
        this.activePipelines.delete(key);
        logger.info('Stopped transcription pipeline', { pipelineKey: key, producerId });
      } catch (err) {
        logger.error('Failed to stop transcription pipeline during shutdown', {
          error: { message: err instanceof Error ? err.message : String(err) },
          pipelineKey: key,
        });
      }
    });

    await Promise.allSettled(stops);
  }
}
