import { opus } from 'prism-media';
import { AssemblyAIProvider } from './AssemblyAIProvider';
import { logger } from '@caroline/shared';
import dgram from 'dgram';
import Redis from 'ioredis';
import { WaveFile } from 'wavefile';
import { activeTranscriptions, rtpPacketsReceived, rtpParseErrors, decodingDuration, utteranceLatency } from './metrics';
import { parseRtpHeader } from './rtp-parser';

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
    logger.debug('RTP Parameters:', { extra: { rtpParameters } });

    const opusCodec = rtpParameters.codecs.find((c: any) => c.mimeType.toLowerCase() === 'audio/opus');
    const opusPT = opusCodec ? opusCodec.payloadType : 100;
    logger.debug(`Detected Opus Payload Type: ${opusPT} for producer ${producerId}`);

    const udpSocket = dgram.createSocket('udp4');
    await new Promise<void>((resolve) => udpSocket.bind(0, '0.0.0.0', resolve));
    const { address, port } = udpSocket.address();
    
    const os = await import('os');
    const interfaces = os.networkInterfaces();
    logger.debug(`UDP Socket bound to ${address}:${port} for producer ${producerId}. Interfaces: ${JSON.stringify(interfaces)}`);

    udpSocket.on('error', (err) => {
      logger.error('UDP Socket error', { error: { message: err.message }, extra: { producerId } });
    });

    const decoder = new opus.Decoder({ frameSize: 960, channels: 2, rate: 48000 });

    const session = {
      udpSocket,
      decoder,
      buffer: [],
      lastEmitTime: Date.now(),
      lobbyId,
      participantId
    };

    decoder.on('error', (err: any) => {
      logger.error('Opus decoder error', { 
        error: { message: err.message }, 
        extra: { producerId, lobbyId, participantId } 
      });
    });

    let pcmCount = 0;
    decoder.on('data', (pcm: Buffer) => {
      pcmCount++;
      if (pcmCount % 100 === 0) {
         logger.debug(`Decoded ${pcmCount} PCM frames for producer ${producerId}`);
      }
      session.buffer.push(pcm);
      
      const now = Date.now();
      if (now - session.lastEmitTime >= this.CHUNK_DURATION_MS) {
        const totalSize = session.buffer.reduce((acc, b) => acc + b.length, 0);
        logger.debug(`Emitting chunk for producer ${producerId}, frames: ${session.buffer.length}, total pcm bytes: ${totalSize}`);
        this.emitChunk(producerId);
      }
    });

    let packetCount = 0;
    let currentOpusPT = opusPT;

    udpSocket.on('message', (msg) => {
      packetCount++;
      rtpPacketsReceived.inc();

      const endTimer = decodingDuration.startTimer();
      try {
        // Parse RTP header using RFC 3550-compliant parser
        const parsed = parseRtpHeader(msg);

        if (!parsed.ok) {
          rtpParseErrors.inc({ reason: parsed.error });
          if (packetCount <= 10) {
            logger.warn(`RTP parse failed for packet #${packetCount}: ${parsed.error}, size=${msg.length}`);
          }
          return;
        }

        const { payloadOffset, paddingLength, payloadType } = parsed.result;

        if (packetCount <= 5) {
          logger.debug(`RTP packet #${packetCount}: size=${msg.length}, PT=${payloadType}, offset=${payloadOffset}, padding=${paddingLength}, ext=${parsed.result.hasExtension}, csrc=${parsed.result.csrcCount}`);
          logger.debug(`RTP header hex: ${msg.slice(0, Math.min(48, msg.length)).toString('hex')}`);
        }

        // Ignore RTCP packets (PT 200-204)
        if (payloadType >= 200 && payloadType <= 204) {
          return;
        }

        // Log payload type changes
        if (payloadType !== currentOpusPT) {
          if (packetCount === 1 || packetCount % 100 === 0) {
            logger.warn(`Payload type changed for producer ${producerId}: ${currentOpusPT} → ${payloadType}. Adapting.`);
          }
          currentOpusPT = payloadType;
        }

        if (packetCount % 100 === 0) {
          logger.debug(`Received ${packetCount} RTP packets for producer ${producerId}`);
        }

        // Extract Opus payload
        const opusPayload = msg.slice(payloadOffset, msg.length - paddingLength);

        if (packetCount <= 5) {
          const tocByte = opusPayload[0];
          logger.debug(`Opus payload: size=${opusPayload.length}, TOC=0x${tocByte.toString(16)}, hex=${opusPayload.slice(0, 8).toString('hex')}...`);
        }

        const success = decoder.write(opusPayload);
        if (!success && packetCount <= 10) {
          logger.warn('Decoder write returned false (backpressure)');
        }
      } catch (err: any) {
        logger.error('Error decoding RTP packet', { error: { message: err.message } });
      } finally {
        endTimer();
      }
    });

    decoder.on('drain', () => {
      logger.debug('Decoder drained');
    });

    this.activeTranscriptionsMap.set(producerId, session);
    activeTranscriptions.inc();

    setTimeout(() => {
      const activeSession = this.activeTranscriptionsMap.get(producerId);
      if (activeSession && packetCount === 0) {
        logger.warn(`No RTP packets received for producer ${producerId} after 5 seconds`, {
          extra: { lobbyId, participantId }
        });
      }
    }, 5000);

    return {
      ip: process.env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1',
      port,
    };
  }

  private async emitChunk(producerId: string) {
    const session = this.activeTranscriptionsMap.get(producerId);
    if (!session || session.buffer.length === 0) return;

    const pcmData = Buffer.concat(session.buffer);
    session.buffer = [];
    session.lastEmitTime = Date.now();

    if (pcmData.length === 0) {
      logger.debug(`Empty PCM buffer for ${producerId}, skipping chunk`);
      return;
    }

    if (pcmData.length % 4 !== 0) {
      logger.warn(`PCM buffer length ${pcmData.length} not aligned to stereo sample boundary (4 bytes), may indicate decoder issues`);
    }

    // Downsample 48kHz Stereo to 16kHz Mono
    // 48kHz → 16kHz = take every 3rd sample
    // Stereo → Mono = take left channel only
    // Each stereo sample pair = 4 bytes (2x int16). Stride = 3 pairs = 12 bytes input → 2 bytes output.
    const outputSamples = Math.floor(pcmData.length / 12);
    const mono16k = Buffer.alloc(outputSamples * 2);
    let maxAmp = 0;
    for (let i = 0, j = 0; i + 1 < pcmData.length && j + 1 < mono16k.length; i += 12, j += 2) {
      const val = pcmData.readInt16LE(i);
      const absVal = Math.abs(val);
      if (absVal > maxAmp) maxAmp = absVal;
      mono16k.writeInt16LE(val, j);
    }

    logger.debug(`Chunk stats for ${producerId}: total_pcm=${pcmData.length}, mono16k=${mono16k.length}, max_amp=${maxAmp}`);

    if (maxAmp === 0) {
      logger.debug(`Silent chunk for ${producerId} (maxAmp=0), skipping transcription`);
      return;
    }

    // Create WAV buffer
    const wav = new WaveFile();
    wav.fromScratch(1, 16000, '16', mono16k);
    const wavBuffer = Buffer.from(wav.toBuffer());

    if (wavBuffer.length > 44) {
      logger.debug(`WAV Header: ${wavBuffer.slice(0, 44).toString('hex')}`);
    }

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
