import { OpusEncoder } from '@discordjs/opus';
import { StreamingTranscriber } from 'assemblyai';
import { AssemblyAIProvider, TranscriptionUtterance } from './AssemblyAIProvider';
import { logger, UTTERANCE_STREAM_FIELDS } from '@caroline/shared';
import dgram from 'dgram';
import Redis from 'ioredis';
import {
  activeTranscriptions,
  rtpPacketsReceived,
  rtpParseErrors,
  decodingDuration,
  utteranceLatency,
  noRtpWarning,
  realtimeTranscriptionErrors,
  realtimeReconnectAttempts,
  realtimeReconnectExhausted,
} from './metrics';
import { parseRtpHeader } from './rtp-parser';
import { AUDIO_CONFIG, DOWNSAMPLE_STRIDE } from './audio-config';

interface Session {
  udpSocket: dgram.Socket;
  decoder: OpusEncoder;
  lobbyId: string;
  participantId: string;
  streaming: StreamingTranscriber;
  reconnectAttempts: number;
  pcmBuffer: Buffer[];
}

export class TranscriptionManager {
  private activeTranscriptionsMap: Map<string, Session> = new Map();
  private redis: Redis;

  constructor(
    private transcriptionProvider: AssemblyAIProvider
  ) {
    this.redis = new Redis(process.env['REDIS_URL'] || 'redis://localhost:6379');
  }

  async startTranscription(
    lobbyId: string,
    producerId: string,
    participantId: string,
    rtpParameters: { codecs: Array<{ mimeType: string; payloadType: number }> }
  ) {
    logger.info(`Starting transcription for producer ${producerId}`, { extra: { lobbyId, participantId } });
    logger.debug('RTP Parameters:', { extra: { rtpParameters } });

    const opusCodec = rtpParameters.codecs.find((c) => c.mimeType.toLowerCase() === 'audio/opus');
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

    const decoder = new OpusEncoder(AUDIO_CONFIG.opus.sampleRate, AUDIO_CONFIG.opus.channels);

    const streaming = this.transcriptionProvider.createStreamingTranscriber({
      lobbyId,
      participantId,
      speechModel: AUDIO_CONFIG.streamingSpeechModel,
    });

    const session: Session = {
      udpSocket,
      decoder,
      lobbyId,
      participantId,
      streaming,
      reconnectAttempts: 0,
      pcmBuffer: [],
    };

    this.wireStreamingEvents(producerId, session);
    await streaming.connect();

    this.activeTranscriptionsMap.set(producerId, session);
    activeTranscriptions.inc();

    let packetCount = 0;
    let decodeErrors = 0;
    let decodedFrames = 0;
    let currentOpusPT = opusPT;
    let ptMisalignWarned = false;
    const ptsSeen: number[] = [];

    udpSocket.on('message', (msg) => {
      if (packetCount === 0) {
        logger.info(`UDP Socket received first packet for producer ${producerId}!`, { size: msg.length });
      }
      packetCount++;
      rtpPacketsReceived.inc();

      const endTimer = decodingDuration.startTimer();
      try {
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
        }

        ptsSeen.push(payloadType);

        if (packetCount === 1) {
          if (payloadType >= 72 && payloadType <= 76) {
             logger.debug(`First packet for ${producerId} is RTCP (PT=${payloadType}), waiting for audio to lock PT.`);
          } else {
             logger.info(`Locking Opus PT to ${payloadType} (negotiated: ${opusPT}) for producer ${producerId}`);
             currentOpusPT = payloadType;
          }
        }

        if (currentOpusPT === 0 && (payloadType < 72 || payloadType > 76)) {
             logger.info(`Locked Opus PT to ${payloadType} after skipping RTCP for producer ${producerId}`);
             currentOpusPT = payloadType;
        }

        if (packetCount >= 50 && decodedFrames === 0 && !ptMisalignWarned) {
          ptMisalignWarned = true;
          const distinctPTs = [...new Set(ptsSeen)].sort((a, b) => a - b);
          logger.warn('First 50 packets produced no decoded audio frames', {
            extra: { producerId, opusPT, negotiatedOpusPT: opusPT, distinctPTsSeen: distinctPTs }
          });
        }

        if (payloadType !== currentOpusPT) {
          if (packetCount % 500 === 0) {
            logger.debug(`Skipping non-Opus packet: PT=${payloadType}, expected=${currentOpusPT}`);
          }
          return;
        }

        if (packetCount % 100 === 0) {
          logger.debug(`Received ${packetCount} RTP packets for producer ${producerId}, decoded=${decodedFrames}, errors=${decodeErrors}`);
        }

        const opusPayload = Buffer.from(msg.slice(payloadOffset, msg.length - paddingLength));

        const pcm = decoder.decode(opusPayload);
        decodedFrames++;

        if (decodedFrames === 1) {
          logger.info(`First successful decode for producer ${producerId}: pcm=${pcm.length} bytes`);
        }

        const mono16k = this.downsampleOpusFrameTo16kMono(pcm);
        if (mono16k.length > 0) {
          // AssemblyAI v3 requires >= 50ms per chunk; Opus frames are ~20ms.
          // Buffer 3+ frames (~60ms) before sending.
          session.pcmBuffer.push(mono16k);
          if (session.pcmBuffer.length >= 3) {
            const chunk = Buffer.concat(session.pcmBuffer);
            session.pcmBuffer = [];
            session.streaming.sendAudio(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.length));
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        decodeErrors++;
        if (decodeErrors <= 5) {
          logger.warn(`Opus decode error #${decodeErrors} at packet ${packetCount}: ${message}`);
        }
      } finally {
        endTimer();
      }
    });

    setTimeout(() => {
      const activeSession = this.activeTranscriptionsMap.get(producerId);
      if (activeSession && packetCount === 0) {
        logger.warn(`No RTP packets received for producer ${producerId} after 5 seconds`, {
          extra: { lobbyId, participantId }
        });
        noRtpWarning.set({ producerId, lobbyId, participantId }, 1);
      }
    }, 5000);

    return {
      ip: process.env['MEDIASOUP_ANNOUNCED_IP'] || '127.0.0.1',
      port,
    };
  }

  async stopTranscription(producerId: string) {
    const session = this.activeTranscriptionsMap.get(producerId);
    if (!session) return;

    try {
      await session.streaming.close();
    } catch (err) {
      logger.warn('StreamingTranscriber close failed during stop', {
        error: { message: err instanceof Error ? err.message : String(err) }, extra: { producerId },
      });
    }
    session.udpSocket.close();
    this.activeTranscriptionsMap.delete(producerId);
    activeTranscriptions.dec();
    logger.info(`Stopped transcription for producer ${producerId}`);
  }

  async shutdown(): Promise<void> {
    const ids = Array.from(this.activeTranscriptionsMap.keys());
    logger.info('Shutting down TranscriptionManager', { activeCount: ids.length });
    for (const id of ids) {
      try {
        await this.stopTranscription(id);
      } catch (err) {
        logger.error('Error stopping transcription during shutdown', {
          error: { message: err instanceof Error ? err.message : String(err) },
          producerId: id,
        });
      }
    }
  }

  private downsampleOpusFrameTo16kMono(pcm: Buffer): Buffer {
    const outputSamples = Math.floor(pcm.length / DOWNSAMPLE_STRIDE);
    const outBytesPerSample = AUDIO_CONFIG.output.bitDepth / 8;
    const mono16k = Buffer.alloc(outputSamples * outBytesPerSample);
    for (let i = 0, j = 0; i + 1 < pcm.length && j + 1 < mono16k.length; i += DOWNSAMPLE_STRIDE, j += outBytesPerSample) {
      mono16k.writeInt16LE(pcm.readInt16LE(i), j);
    }
    return mono16k;
  }

  private wireStreamingEvents(producerId: string, session: Session) {
    const { streaming, lobbyId, participantId } = session;

    streaming.on('open', (event) => {
      // v3 BeginEvent: { type: "Begin", id, expires_at }
      logger.info('StreamingTranscriber session open', {
        extra: { producerId, lobbyId, participantId, sessionId: event.id },
      });
    });

    streaming.on('turn', (event) => {
      // v3 TurnEvent: { type: "Turn", end_of_turn, transcript, ... }
      if (!event.end_of_turn) {
        logger.debug('Partial turn (in-progress)', {
          extra: { producerId, lobbyId, participantId, text: event.transcript?.slice(0, 80) },
        });
        return;
      }
      if (!event.transcript || event.transcript.trim().length === 0) return;
      const utterance: TranscriptionUtterance = {
        text: event.transcript,
        confidence: 1.0,
        participantId,
        speaker: participantId,
        lobbyId,
        timestamp: Date.now(),
        isFinal: true,
        utteranceId: `${participantId}:${Date.now()}`,
      };
      this.publishUtterance(utterance, session);
    });

    streaming.on('error', (error) => {
      logger.error('StreamingTranscriber error', {
        error: { message: error.message }, extra: { producerId, lobbyId, participantId },
      });
      realtimeTranscriptionErrors.inc({ type: 'streaming_session' });
      this.handleStreamingReconnect(producerId, session).catch(err => {
        logger.error('Streaming reconnect failed', {
          error: { message: err instanceof Error ? err.message : String(err) },
        });
      });
    });

    streaming.on('close', (code, reason) => {
      logger.info('StreamingTranscriber closed', {
        extra: { producerId, lobbyId, participantId, code, reason },
      });
    });
  }

  private async publishUtterance(utterance: TranscriptionUtterance, session: { lobbyId: string; participantId: string }) {
    utteranceLatency.observe(0);
    logger.info(`Publishing ${utterance.text.length} char utterance`, {
      extra: { lobbyId: session.lobbyId, participantId: session.participantId },
    });
    this.redis.publish('transcription:utterance', JSON.stringify(utterance));

    const fieldValues: Record<string, string> = {
      userId: utterance.participantId,
      speaker: utterance.speaker,
      type: 'transcript',
      content: utterance.text,
      timestamp: utterance.timestamp.toString(),
      utteranceId: utterance.utteranceId || '',
    };

    await this.redis.xadd(
      `lobby:${session.lobbyId}:stream`,
      'MAXLEN', '~', '10000',
      '*',
      ...UTTERANCE_STREAM_FIELDS.flatMap(f => [f, fieldValues[f]!]),
    );
  }

  private async handleStreamingReconnect(producerId: string, session: Session) {
    if (session.reconnectAttempts >= 3) {
      logger.error('Streaming reconnect exhausted — closing pipeline', { extra: { producerId } });
      realtimeReconnectExhausted.inc();
      return;
    }
    const backoffMs = [1000, 2000, 5000][session.reconnectAttempts];
    session.reconnectAttempts += 1;
    realtimeReconnectAttempts.inc();
    logger.warn('Streaming reconnect attempt', {
      extra: { producerId, attempt: session.reconnectAttempts, backoffMs },
    });
    await new Promise(resolve => setTimeout(resolve, backoffMs));
    try {
      session.streaming.close();
    } catch { /* already closed */ }
    session.streaming = this.transcriptionProvider.createStreamingTranscriber({
      lobbyId: session.lobbyId,
      participantId: session.participantId,
      speechModel: AUDIO_CONFIG.streamingSpeechModel,
    });
    this.wireStreamingEvents(producerId, session);
    await session.streaming.connect();
    session.reconnectAttempts = 0;
  }
}
