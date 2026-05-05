import { WebRtcService } from './webrtc.service';
import { SseService } from './sse.service';
import { logger } from '@caroline/shared';
import Redis from 'ioredis';
import { Producer } from 'mediasoup/node/lib/types';
import { createInternalClient } from './api.client';
import * as dns from 'node:dns/promises';

export class TranscriptionService {
  private redis: Redis;
  private workerClient: ReturnType<typeof createInternalClient>;

  constructor(
    private webrtcService: WebRtcService,
    private sseService: SseService
  ) {
    const audioWorkerUrl = process.env.AUDIO_WORKER_URL || 'http://localhost:4060';
    this.workerClient = createInternalClient(audioWorkerUrl);
    this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

    // Subscribe to transcription utterances from the audio worker
    const sub = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
    sub.subscribe('transcription:utterance');
    sub.on('message', (channel, message) => {
      if (channel === 'transcription:utterance') {
        const utterance = JSON.parse(message);
        this.sseService.broadcastUtterance(utterance.lobbyId, utterance);
      }
    });

    this.webrtcService.on('newproducer', ({ producer, lobbyId }) => {
      if (producer.kind === 'audio') {
        this.handleAudioProducer(producer, lobbyId).catch(err => {
            logger.error('Error in handleAudioProducer delegation', { error: { message: err.message } });
        });
      }
    });
  }

  private async handleAudioProducer(producer: Producer, lobbyId: string) {
    try {
      const participantId = (producer.appData.userId as string) || producer.id;
      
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
      });

      const { ip, port } = response;

      // Create a PlainTransport on OUR side to pipe the media to the worker
      const router = await this.webrtcService.getOrCreateRouter(lobbyId);
      const transport = await router.createPlainTransport({
        listenIp: { ip: '0.0.0.0', announcedIp: process.env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1' },
        rtcpMux: true,
        comedia: false,
      });

      let resolvedIp = ip;
      try {
        const lookup = await dns.lookup(ip);
        resolvedIp = lookup.address;
        logger.debug(`Resolved audio-worker hostname ${ip} to ${resolvedIp}`);
      } catch (err: any) {
        logger.error(`Failed to resolve ${ip}`, { error: { message: err.message } });
      }

      // Connect to the Audio Worker's UDP port
      await transport.connect({
        ip: resolvedIp,
        port,
      });

      // Consume the producer and pipe it to the PlainTransport
      const opusCodec = producer.rtpParameters.codecs.find(c => c.mimeType.toLowerCase() === 'audio/opus');

      // Use the router's audio-compatible header extensions so mediasoup
      // properly negotiates them. The audio worker's RTP parser handles
      // extension headers per RFC 3550, so they are safe to include.
      const routerCapabilities = router.rtpCapabilities;
      const audioExtensions = (routerCapabilities.headerExtensions || []).filter(
        ext => ext.kind === 'audio' || ext.kind === undefined
      );

      const consumer = await transport.consume({
        producerId: producer.id,
        rtpCapabilities: {
          codecs: opusCodec ? [opusCodec] : producer.rtpParameters.codecs,
          headerExtensions: audioExtensions,
        },
      });

      logger.info(`Created consumer for audio producer`, {
        extra: {
          consumerId: consumer.id,
          producerId: producer.id,
          kind: consumer.kind,
          type: consumer.type,
          paused: consumer.paused,
          headerExtensions: consumer.rtpParameters.headerExtensions?.length ?? 0,
        }
      });
      
      // Ensure the consumer is actively flowing
      await consumer.resume();
      
      consumer.on('transportclose', () => {
        logger.info(`Consumer transport closed`, { extra: { consumerId: consumer.id } });
      });
      
      consumer.on('producerclose', () => {
        logger.info(`Consumer producer closed`, { extra: { consumerId: consumer.id } });
      });
      
      consumer.on('producerpause', () => {
         logger.info(`Consumer producer paused`, { extra: { consumerId: consumer.id } });
      });
      
      consumer.on('producerresume', () => {
         logger.info(`Consumer producer resumed`, { extra: { consumerId: consumer.id } });
      });

      producer.on('@close', () => {
        this.workerClient('/transcribe/stop', {
          method: 'POST',
          params: {},
          body: {
            producerId: producer.id
          }
        }).catch(err => {
          logger.error('Failed to notify Audio Worker to stop transcription', { error: { message: err.message } });
        });
        transport.close();
      });

      logger.info(`Audio producer ${producer.id} piped to worker at ${ip}:${port}`);

    } catch (error: any) {
      logger.error('Error handling audio producer for transcription delegation', {
        error: { message: error.message },
        extra: { producerId: producer.id, lobbyId }
      });
    }
  }
}
