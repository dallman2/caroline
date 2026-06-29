import { OpusEncoder } from '@discordjs/opus';
import { AssemblyAIProvider } from './AssemblyAIProvider';
import { logger, UTTERANCE_STREAM_FIELDS } from '@caroline/shared';
import dgram from 'dgram';
import Redis from 'ioredis';
import { WaveFile } from 'wavefile';
import { activeTranscriptions, rtpPacketsReceived, rtpParseErrors, decodingDuration, utteranceLatency, noRtpWarning } from './metrics';
import { parseRtpHeader } from './rtp-parser';
import { AUDIO_CONFIG, BYTES_PER_INPUT_SAMPLE, DOWNSAMPLE_STRIDE } from './audio-config';

export class TranscriptionManager {
  private activeTranscriptionsMap: Map<string, {
    udpSocket: dgram.Socket;
    decoder: OpusEncoder;
    buffer: Buffer[];
    lastEmitTime: number;
    lobbyId: string;
    participantId: string;
    flushTimer?: NodeJS.Timeout;
    _emptyBufferWarned?: boolean;
  }> = new Map();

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

    const session: {
      udpSocket: dgram.Socket;
      decoder: OpusEncoder;
      buffer: Buffer[];
      lastEmitTime: number;
      lobbyId: string;
      participantId: string;
      flushTimer?: NodeJS.Timeout;
      _emptyBufferWarned?: boolean;
    } = {
      udpSocket,
      decoder,
      buffer: [],
      lastEmitTime: Date.now(),
      lobbyId,
      participantId,
    };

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

        // On the first packet, lock the PT if it's not RTCP
        if (packetCount === 1) {
          if (payloadType >= 72 && payloadType <= 76) {
             logger.debug(`First packet for ${producerId} is RTCP (PT=${payloadType}), waiting for audio to lock PT.`);
          } else {
             logger.info(`Locking Opus PT to ${payloadType} (negotiated: ${opusPT}) for producer ${producerId}`);
             currentOpusPT = payloadType;
          }
        }

        // If not locked yet, try to lock to the first non-RTCP packet
        if (currentOpusPT === 0 && (payloadType < 72 || payloadType > 76)) {
             logger.info(`Locked Opus PT to ${payloadType} after skipping RTCP for producer ${producerId}`);
             currentOpusPT = payloadType;
        }

        // One-shot WARN: packets arrive but nothing decodes after 50 packets
        if (packetCount >= 50 && decodedFrames === 0 && !ptMisalignWarned) {
          ptMisalignWarned = true;
          const distinctPTs = [...new Set(ptsSeen)].sort((a, b) => a - b);
          logger.warn('First 50 packets produced no decoded audio frames', {
            extra: { producerId, opusPT, negotiatedOpusPT: opusPT, distinctPTsSeen: distinctPTs }
          });
        }

        // Skip non-Opus packets (RTCP shows up as PT 72-76 due to 7-bit field)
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

        session.buffer.push(pcm);

        const now = Date.now();
        if (now - session.lastEmitTime >= AUDIO_CONFIG.chunkDurationMs) {
          this.emitChunk(producerId).catch(err => {
            logger.error('emitChunk failed on RTP message', { error: { message: err instanceof Error ? err.message : String(err) }, extra: { producerId } });
          });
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

    this.activeTranscriptionsMap.set(producerId, session);
    activeTranscriptions.inc();

    session.flushTimer = setInterval(() => {
      this.emitChunk(producerId).catch(err => {
        logger.error('Flush timer emitChunk failed', { error: { message: err instanceof Error ? err.message : String(err) }, extra: { producerId } });
      });
    }, AUDIO_CONFIG.chunkDurationMs);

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

  private async emitChunk(producerId: string) {
    const session = this.activeTranscriptionsMap.get(producerId);
    if (!session) {
      logger.debug(`emitChunk called for unknown producer ${producerId}`);
      return;
    }
    if (session.buffer.length === 0) {
      if (!session._emptyBufferWarned) {
        session._emptyBufferWarned = true;
        logger.warn('emitChunk empty buffer — no RTP audio data received', {
          extra: { lobbyId: session.lobbyId, producerId, participantId: session.participantId }
        });
      } else {
        logger.debug(`emitChunk called for ${producerId} with empty buffer, skipping`);
      }
      return;
    }
    session._emptyBufferWarned = false;

    const bufferCount = session.buffer.length;
    const pcmData = Buffer.concat(session.buffer);
    session.buffer = [];
    session.lastEmitTime = Date.now();

    logger.info(`Flushing chunk for ${producerId}: ${bufferCount} buffers, ${pcmData.length} PCM bytes`);

    if (pcmData.length % BYTES_PER_INPUT_SAMPLE !== 0) {
      logger.warn(`PCM buffer length ${pcmData.length} not aligned to sample boundary (${BYTES_PER_INPUT_SAMPLE} bytes)`);
    }

    const outputSamples = Math.floor(pcmData.length / DOWNSAMPLE_STRIDE);
    const outBytesPerSample = AUDIO_CONFIG.output.bitDepth / 8;
    const mono16k = Buffer.alloc(outputSamples * outBytesPerSample);
    let maxAmp = 0;
    for (let i = 0, j = 0; i + 1 < pcmData.length && j + 1 < mono16k.length; i += DOWNSAMPLE_STRIDE, j += outBytesPerSample) {
      const val = pcmData.readInt16LE(i);
      const absVal = Math.abs(val);
      if (absVal > maxAmp) maxAmp = absVal;
      mono16k.writeInt16LE(val, j);
    }

    logger.debug(`Chunk stats for ${producerId}: total_pcm=${pcmData.length}, mono16k=${mono16k.length}, max_amp=${maxAmp}`);

    if (maxAmp === 0) {
      logger.info(`Silent chunk for ${producerId} (maxAmp=0), skipping transcription`);
      return;
    }

    // Create WAV buffer — pass Int16Array so wavefile treats each 16-bit value as one sample
    const samples = new Int16Array(mono16k.buffer, mono16k.byteOffset, mono16k.length / outBytesPerSample);
    const wav = new WaveFile();
    wav.fromScratch(AUDIO_CONFIG.output.channels, AUDIO_CONFIG.output.sampleRate, String(AUDIO_CONFIG.output.bitDepth), samples);
    const wavBuffer = Buffer.from(wav.toBuffer());

    if (wavBuffer.length > 44) {
      logger.debug(`WAV Header: ${wavBuffer.slice(0, 44).toString('hex')}`);
    }

    logger.info(`Sending ${wavBuffer.length} byte WAV chunk to AssemblyAI for ${producerId}`, {
      extra: { lobbyId: session.lobbyId, participantId: session.participantId }
    });

    const startTime = Date.now();
    const utterances = await this.transcriptionProvider.transcribeChunk(
      wavBuffer,
      session.lobbyId,
      session.participantId
    );

    for (const utterance of utterances) {
      utteranceLatency.observe((Date.now() - startTime) / 1000);
      
      logger.info(`Published utterance (${utterance.text.length} chars) for ${producerId}`, {
        extra: { lobbyId: session.lobbyId, text: utterance.text.slice(0, 100) }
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

      this.redis.xadd(
        `lobby:${session.lobbyId}:stream`, 
        'MAXLEN', '~', '10000', 
        '*', 
        ...UTTERANCE_STREAM_FIELDS.flatMap(f => [f, fieldValues[f]!])
      );
    }
  }

  async stopTranscription(producerId: string) {
    const session = this.activeTranscriptionsMap.get(producerId);
    if (session) {
      if (session.flushTimer) clearInterval(session.flushTimer);

      // Flush remaining buffer
      await this.emitChunk(producerId);

      session.udpSocket.close();
      this.activeTranscriptionsMap.delete(producerId);
      activeTranscriptions.dec();
      logger.info(`Stopped transcription for producer ${producerId}`);
    }
  }

  /**
   * Graceful shutdown: stops all active transcriptions, closes UDP sockets.
   */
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
}
