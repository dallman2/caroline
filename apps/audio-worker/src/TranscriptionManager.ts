import { opus } from 'prism-media';
import { AssemblyAIProvider, TranscriptionUtterance } from './AssemblyAIProvider';
import { logger } from '@caroline/shared';
import dgram from 'dgram';
import Redis from 'ioredis';
import { activeTranscriptions, rtpPacketsReceived, decodingDuration } from './metrics';

export class TranscriptionManager {
  private activeTranscriptionsMap: Map<string, {
    udpSocket: dgram.Socket;
    transcriber: any;
    decoder: any;
  }> = new Map();

  private redis: Redis;

  constructor(
    private transcriptionProvider: AssemblyAIProvider
  ) {
    this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
  }

  async startTranscription(
    lobbyId: string,
    producerId: string,
    participantId: string,
    rtpParameters: any
  ) {
    logger.info(`Starting transcription for producer ${producerId}`, { extra: { lobbyId, participantId } });

    // Create UDP socket to receive the RTP packets
    const udpSocket = dgram.createSocket('udp4');
    
    // Bind to 0.0.0.0 to be reachable from outside the container
    await new Promise<void>((resolve) => udpSocket.bind(0, '0.0.0.0', resolve));
    const udpPort = udpSocket.address().port;

    // Initialize AssemblyAI Real-time
    const transcriber = await this.transcriptionProvider.createRealtimeTranscriber(
      lobbyId,
      participantId,
      (utterance) => {
        // Publish to Redis Pub/Sub for the backend to hear
        this.redis.publish('transcription:utterance', JSON.stringify(utterance));
        
        // Also push to the Redis Stream for the distiller (if final)
        if (utterance.isFinal) {
            this.redis.xadd(
                `lobby:${lobbyId}:stream`, 
                'MAXLEN', '~', '10000', 
                '*', 
                'userId', utterance.participantId,
                'type', 'transcript', 
                'content', utterance.text,
                'timestamp', utterance.timestamp.toString()
            );
        }
      }
    );

    // Initialize Opus Decoder (16kHz mono for AssemblyAI)
    // We use prism-media's Decoder which handles raw Opus frames.
    const decoder = new opus.Decoder({ frameSize: 960, channels: 1, rate: 16000 });

    decoder.on('data', (pcm) => {
      transcriber.sendAudio(pcm);
    });

    // Handle incoming UDP packets (RTP)
    udpSocket.on('message', (msg) => {
      rtpPacketsReceived.inc();
      const endTimer = decodingDuration.startTimer();
      // RTP Header is at least 12 bytes.
      // Payload follows the header.
      // We assume the payload is raw Opus (standard for Mediasoup Opus producers).
      try {
        const opusPayload = msg.slice(12);
        if (opusPayload.length > 0) {
            decoder.write(opusPayload);
        }
      } catch (err: any) {
        logger.error('Error decoding RTP packet', { error: { message: err.message } });
      } finally {
        endTimer();
      }
    });

    udpSocket.on('error', (err) => {
        logger.error('UDP Socket error', { error: { message: err.message }, extra: { producerId } });
    });

    this.activeTranscriptionsMap.set(producerId, {
      udpSocket,
      transcriber,
      decoder
    });

    activeTranscriptions.inc();

    // Return the announced IP and the UDP port we are listening on
    return {
      ip: process.env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1',
      port: udpPort,
    };
  }

  async stopTranscription(producerId: string) {
    const active = this.activeTranscriptionsMap.get(producerId);
    if (active) {
      active.transcriber.close();
      active.udpSocket.close();
      active.decoder.destroy();
      this.activeTranscriptionsMap.delete(producerId);
      activeTranscriptions.dec();
      logger.info(`Stopped transcription for producer ${producerId}`);
    }
  }
}
