import { opus } from 'prism-media';
import { AssemblyAIProvider } from './AssemblyAIProvider';
import { logger } from '@caroline/shared';
import dgram from 'dgram';
import Redis from 'ioredis';
import { WaveFile } from 'wavefile';
import { activeTranscriptions, rtpPacketsReceived, decodingDuration, utteranceLatency } from './metrics';

export class TranscriptionManager {
  private activeTranscriptionsMap: Map<string, {
    udpSocket: dgram.Socket;
    decoder: any;
    buffer: Buffer[];
    lastEmitTime: number;
    lobbyId: string;
    participantId: string;
  }> = new Map();

  private redis: Redis;
  private readonly CHUNK_DURATION_MS = 4000;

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

    const udpSocket = dgram.createSocket('udp4');
    await new Promise<void>((resolve) => udpSocket.bind(0, '0.0.0.0', resolve));
    const udpPort = udpSocket.address().port;

    const decoder = new opus.Decoder({ frameSize: 960, channels: 1, rate: 16000 });

    const session = {
      udpSocket,
      decoder,
      buffer: [],
      lastEmitTime: Date.now(),
      lobbyId,
      participantId
    };

    decoder.on('data', (pcm: Buffer) => {
      session.buffer.push(pcm);
      
      const now = Date.now();
      if (now - session.lastEmitTime >= this.CHUNK_DURATION_MS) {
        this.emitChunk(producerId);
      }
    });

    udpSocket.on('message', (msg) => {
      rtpPacketsReceived.inc();
      const endTimer = decodingDuration.startTimer();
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

    this.activeTranscriptionsMap.set(producerId, session);
    activeTranscriptions.inc();

    return {
      ip: process.env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1',
      port: udpPort,
    };
  }

  private async emitChunk(producerId: string) {
    const session = this.activeTranscriptionsMap.get(producerId);
    if (!session || session.buffer.length === 0) return;

    const pcmData = Buffer.concat(session.buffer);
    session.buffer = [];
    session.lastEmitTime = Date.now();

    // Create WAV buffer
    const wav = new WaveFile();
    wav.fromScratch(1, 16000, '16', pcmData);
    const wavBuffer = Buffer.from(wav.toBuffer());

    const startTime = Date.now();
    const utterances = await this.transcriptionProvider.transcribeChunk(
      wavBuffer,
      session.lobbyId,
      session.participantId
    );

    for (const utterance of utterances) {
      utteranceLatency.observe((Date.now() - startTime) / 1000);
      
      this.redis.publish('transcription:utterance', JSON.stringify(utterance));
      
      this.redis.xadd(
        `lobby:${session.lobbyId}:stream`, 
        'MAXLEN', '~', '10000', 
        '*', 
        'userId', utterance.participantId,
        'type', 'transcript', 
        'content', utterance.text,
        'timestamp', utterance.timestamp.toString()
      );
    }
  }

  async stopTranscription(producerId: string) {
    const session = this.activeTranscriptionsMap.get(producerId);
    if (session) {
      // Flush remaining buffer
      await this.emitChunk(producerId);
      
      session.udpSocket.close();
      session.decoder.destroy();
      this.activeTranscriptionsMap.delete(producerId);
      activeTranscriptions.dec();
      logger.info(`Stopped transcription for producer ${producerId}`);
    }
  }
}
