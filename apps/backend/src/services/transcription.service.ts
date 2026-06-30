import { WebRtcService } from './webrtc.service';
import { SseService } from './sse.service';
import { logger } from '@caroline/shared';
import Redis from 'ioredis';
import * as mediasoup from 'mediasoup';
import { createInternalClient } from './api.client';
import * as dns from 'node:dns/promises';
import { transcriptionPipelineSetupFailures, transcriptEntriesProduced, transcriptionProducerClosedMidrun } from '../metrics';

interface RedisUtterance {
  text: string;
  confidence: number;
  participantId: string;
  speaker: string;
  lobbyId: string;
  timestamp: number;
  isFinal: boolean;
  utteranceId?: string;
}

interface ActivePipeline {
  producerId: string;
  transport: { close(): void };
}

export class TranscriptionService {
  private redis: Redis;
  private workerClient: ReturnType<typeof createInternalClient>;
  private activePipelines: Map<string, ActivePipeline> = new Map();
  private consumerStates: Map<string, {
    consumerId: string;
    producerId: string;
    rtpFlowing: boolean;
    rtpBytesReceived: number;
    rtpPacketsReceived: number;
    createdAt: number;
  }> = new Map();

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
    sub.on('error', (err) => {
      logger.error('Redis subscription error in TranscriptionService', { error: err });
      void sub.subscribe('transcription:utterance');
    });
    
    void sub.subscribe('transcription:utterance');
    sub.on('message', (channel, message) => {
      if (channel === 'transcription:utterance') {
        try {
          const u = JSON.parse(message) as RedisUtterance;
          logger.debug('Received utterance from Redis', { lobbyId: u.lobbyId, textLength: u.text.length });
          transcriptEntriesProduced.inc({ lobby_id: u.lobbyId });
          this.sseService.broadcastUtterance(u.lobbyId, {
            text: u.text,
            isFinal: u.isFinal,
            confidence: u.confidence,
            participantId: u.participantId,
            speaker: u.speaker || u.participantId,
            timestamp: String(u.timestamp),
            tier: 'cloud-provider',
            mode: 'per-mic',
            utteranceId: u.utteranceId,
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
            const reason = error.message.includes('participantId') ? 'missing_user_id'
              : error.message.includes('worker') ? 'worker_post'
              : 'unknown';
            transcriptionPipelineSetupFailures.inc({ reason });
            logger.error('Error in handleAudioProducer delegation', { error: { message: error.message }, lobbyId, producerId: producer.id });
        });
      }
    });
  }

  private async handleAudioProducer(producer: mediasoup.types.Producer, lobbyId: string) {
    let pipelineKey: string | undefined;
    try {
      const appData = producer.appData as Record<string, unknown>;
      const rawUserId = appData['userId'];
      if (typeof rawUserId !== 'string' || rawUserId.length === 0) {
        logger.error('participantId missing from producer appData — rejecting pipeline', {
          extra: { producerId: producer.id, lobbyId, rawUserId, appDataKeys: Object.keys(appData) },
        });
        return;
      }
      const participantId = rawUserId;

      pipelineKey = `${lobbyId}:${participantId}`;

      // Task 1.1: Per-user dedup — if this user already has a pipeline, close it first
      const existing = this.activePipelines.get(pipelineKey);
      if (existing) {
        logger.info('Replacing existing transcription pipeline for user', {
          extra: { oldProducerId: existing.producerId, newProducerId: producer.id, lobbyId, participantId },
        });
        existing.transport.close();
        void this.workerClient('/transcribe/stop', {
          method: 'POST',
          params: {},
          body: { producerId: existing.producerId },
        }).catch(err => {
          logger.error('Failed to stop old transcription pipeline during replacement', {
            error: { message: err instanceof Error ? err.message : String(err) },
            extra: { producerId: existing.producerId },
          });
        });
        this.activePipelines.delete(pipelineKey);
      }
      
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

      await producer.resume();

      // Create a PlainTransport on OUR side to pipe the media to the worker
      const router = await this.webrtcService.getOrCreateRouter(lobbyId);
      const transport = await router.createPlainTransport({
        listenIp: { ip: '0.0.0.0' },
        rtcpMux: true,
        comedia: false,
      });

      this.activePipelines.set(pipelineKey, { producerId: producer.id, transport });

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

      logger.info('Producer state before consume', {
        extra: {
          producerId: producer.id,
          score: producer.score,
          paused: producer.paused,
          trackReadyState: (producer as unknown as { track?: { readyState?: string } }).track?.readyState,
          trackEnabled: (producer as unknown as { track?: { enabled?: boolean } }).track?.enabled,
        }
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
      let rtpBytesReceived = 0;
      let rtpPacketsReceived = 0;
      const flowCheck = setTimeout(() => {
        if (!rtpFlowing) {
          logger.warn('No RTP data flowing through PlainTransport consumer after 5s', {
            extra: { consumerId: consumer.id, producerId: producer.id }
          });
        }
      }, 5000);
      consumer.on('rtp', (payload?: Buffer) => {
        rtpPacketsReceived++;
        if (payload) rtpBytesReceived += payload.length;
        if (!rtpFlowing) {
          rtpFlowing = true;
          clearTimeout(flowCheck);
          logger.info('RTP data now flowing through PlainTransport', {
            extra: { consumerId: consumer.id, producerId: producer.id }
          });
        }
        this.consumerStates.set(producer.id, {
          consumerId: consumer.id,
          producerId: producer.id,
          rtpFlowing,
          rtpBytesReceived,
          rtpPacketsReceived,
          createdAt: Date.now(),
        });
      });

      producer.on('@close', () => {
        logger.warn('Producer closed, notifying audio worker', { producerId: producer.id, lobbyId, participantId });
        this.consumerStates.delete(producer.id);

        // Task 1.2: only clean up pipeline if this producer is the currently-tracked one for this user
        const tracked = this.activePipelines.get(pipelineKey!);
        if (tracked?.producerId !== producer.id) {
          // This producer was already replaced — pipeline handoff complete, skip duplicate teardown
          return;
        }

        transcriptionProducerClosedMidrun.inc({ lobby_id: lobbyId });
        this.sseService.broadcast(lobbyId, 'producer_closed', { producerId: producer.id, participantId });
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
        this.activePipelines.delete(pipelineKey!);
        transport.close();
      });

      logger.info(`Audio producer ${producer.id} piped to worker at ${resolvedIp}:${port}`);

    } catch (err) {
      const error = err as Error;
      const reason = error.message.includes('PlainTransport') ? 'plain_transport_creation'
        : error.message.includes('consume') ? 'consumer_creation'
        : error.message.includes('connect') ? 'udp_relay_connect'
        : error.message.includes('worker') ? 'worker_post'
        : 'unknown';
      transcriptionPipelineSetupFailures.inc({ reason });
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
      // Remove the partially-created pipeline entry if it matches this producer
      if (pipelineKey) {
        const failedPipeline = this.activePipelines.get(pipelineKey);
        if (failedPipeline?.producerId === producer.id) {
          this.activePipelines.delete(pipelineKey);
        }
      }
    }
  }

  /**
   * Returns consumer state for a given lobby's audio producers.
   * Used by webrtc stats endpoint (Task 2.2).
   */
  getConsumerStatsForLobby(lobbyId: string): Array<{
    consumerId: string;
    producerId: string;
    rtpFlowing: boolean;
    rtpBytesReceived: number;
    rtpPacketsReceived: number;
  }> {
    const stats: Array<{
      consumerId: string;
      producerId: string;
      rtpFlowing: boolean;
      rtpBytesReceived: number;
      rtpPacketsReceived: number;
    }> = [];
    for (const [producerId, state] of this.consumerStates) {
      const pipelineKey = [...this.activePipelines.entries()]
        .find(([, pipeline]) => pipeline.producerId === producerId)?.[0];
      if (pipelineKey?.startsWith(`${lobbyId}:`)) {
        stats.push({
          consumerId: state.consumerId,
          producerId: state.producerId,
          rtpFlowing: state.rtpFlowing,
          rtpBytesReceived: state.rtpBytesReceived,
          rtpPacketsReceived: state.rtpPacketsReceived,
        });
      }
    }
    return stats;
  }

  /**
   * Returns the monotonic transcript entry count for a lobby (Redis XLEN).
   * Used by the e2e stress test harness as a durable production-health signal.
   */
  async getTranscriptCount(lobbyId: string): Promise<number> {
    return this.redis.xlen(`lobby:${lobbyId}:stream`);
  }

  /**
   * Stops all active transcription pipelines (called during graceful shutdown).
   */
  async stopAllPipelines(): Promise<void> {
    const pipelines = Array.from(this.activePipelines.entries());
    logger.info('Stopping all active transcription pipelines', { count: pipelines.length });

    const stops = pipelines.map(async ([key, pipeline]) => {
      try {
        await this.workerClient('/transcribe/stop', {
          method: 'POST',
          params: {},
          body: { producerId: pipeline.producerId },
        });
        this.activePipelines.delete(key);
        logger.info('Stopped transcription pipeline', { pipelineKey: key, producerId: pipeline.producerId });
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
