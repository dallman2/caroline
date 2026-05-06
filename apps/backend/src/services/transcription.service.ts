import { WebRtcService } from './webrtc.service';
import { SseService } from './sse.service';
import { logger } from '@caroline/shared';
import Redis from 'ioredis';
import * as mediasoup from 'mediasoup';
import { createInternalClient } from './api.client';
import * as dns from 'node:dns/promises';

export class TranscriptionService {
  private redis: Redis;
  private workerClient: ReturnType<typeof createInternalClient>;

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
          const utterance = JSON.parse(message) as Record<string, unknown> & { lobbyId: string, text: string };
          logger.debug('Received utterance from Redis', { lobbyId: utterance.lobbyId, textLength: utterance.text.length });
          this.sseService.broadcastUtterance(utterance.lobbyId, utterance as any);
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
      const participantId = (producer.appData['userId'] as string | undefined) || producer.id;
      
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

      // Create a PlainTransport on OUR side to pipe the media to the worker
      const router = await this.webrtcService.getOrCreateRouter(lobbyId);
      const transport = await router.createPlainTransport({
        // Bind to all interfaces. In container environments, 0.0.0.0 is usually best.
        listenIp: { ip: '0.0.0.0', announcedIp: process.env['MEDIASOUP_ANNOUNCED_IP'] || '127.0.0.1' },
        rtcpMux: false, // Set to false to simplify; worker doesn't use RTCP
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
      const opusCodec = producer.rtpParameters.codecs.find((c: any) => c.mimeType.toLowerCase() === 'audio/opus');

      const routerCapabilities = router.rtpCapabilities;
      const audioExtensions = (routerCapabilities.headerExtensions || []).filter(
        (ext: any) => ext.kind === 'audio' || ext.kind === undefined
      );

      const consumer = await transport.consume({
        producerId: producer.id,
        rtpCapabilities: {
          codecs: (opusCodec ? [opusCodec] : producer.rtpParameters.codecs) as unknown as mediasoup.types.RtpCodecCapability[],
          headerExtensions: audioExtensions as any[],
        },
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
        transport.close();
      });

      logger.info(`Audio producer ${producer.id} piped to worker at ${resolvedIp}:${port}`);

    } catch (err) {
      const error = err as Error;
      logger.error('Error handling audio producer for transcription delegation', {
        error: { message: error.message },
        extra: { producerId: producer.id, lobbyId }
      });
    }
  }
}
