import { WebRtcService } from './webrtc.service';
import { SseService } from './sse.service';
import { logger } from '@caroline/shared';
import Redis from 'ioredis';
import axios from 'axios';

export class TranscriptionService {
  private audioWorkerUrl: string;
  private redis: Redis;

  constructor(
    private webrtcService: WebRtcService,
    private sseService: SseService
  ) {
    this.audioWorkerUrl = process.env.AUDIO_WORKER_URL || 'http://localhost:4060';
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

  private async handleAudioProducer(producer: any, lobbyId: string) {
    try {
      const participantId = producer.appData.userId || producer.id;
      
      logger.info(`Notifying Audio Worker to start transcription`, { 
        extra: { producerId: producer.id, lobbyId, participantId } 
      });

      // Tell audio worker to start and get its listening port
      const response = await axios.post(`${this.audioWorkerUrl}/transcribe/start`, {
        lobbyId,
        producerId: producer.id,
        participantId,
        rtpParameters: producer.rtpParameters
      });

      const { ip, port } = response.data;

      // Create a PlainTransport on OUR side to pipe the media to the worker
      const router = await this.webrtcService.getOrCreateRouter(lobbyId);
      const transport = await router.createPlainTransport({
        listenIp: { ip: '127.0.0.1' },
        rtcpMux: false,
        comedia: false,
      });

      // Connect to the Audio Worker's UDP port
      await transport.connect({
        ip,
        port,
      });

      // Consume the producer and pipe it to the PlainTransport
      await transport.consume({
        producerId: producer.id,
        rtpCapabilities: router.rtpCapabilities,
      });

      producer.on('@close', () => {
        axios.post(`${this.audioWorkerUrl}/transcribe/stop`, {
          producerId: producer.id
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
