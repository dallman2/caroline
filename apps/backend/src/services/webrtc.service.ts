import * as mediasoup from 'mediasoup';
import { logger } from '@caroline/shared';
import { EventEmitter } from 'events';
import type { MediasoupSupervisor, SupervisorRestartedPayload } from './mediasoup-supervisor';

// Per Phase 2 out-of-scope, this service manages a single mediasoup worker
// supervised by MediasoupSupervisor. Multi-worker load balancing is deferred.

export class WebRtcService extends EventEmitter {
  private routers: Map<string, mediasoup.types.Router> = new Map();
  private transports: Map<string, mediasoup.types.WebRtcTransport> = new Map();
  private producers: Map<string, mediasoup.types.Producer> = new Map();

  constructor(private supervisor: MediasoupSupervisor) {
    super();
    this.supervisor.on('restarted', (payload: SupervisorRestartedPayload) =>
      this.handleWorkerRestart(payload),
    );
  }

  private async handleWorkerRestart(payload: SupervisorRestartedPayload): Promise<void> {
    const { correlation_id } = payload;
    const oldRouters = new Map(this.routers);
    this.routers.clear();
    this.transports.clear();
    this.producers.clear();

    const affectedLobbyIds = Array.from(oldRouters.keys());
    logger.info('WebRtcService cleared router/transport state after worker restart', {
      correlation_id,
      affectedLobbies: affectedLobbyIds.length,
    });

    // Proactively recreate routers on the new worker
    const mapping: Array<{ lobbyId: string; oldRouterId: string; newRouterId: string }> = [];
    for (const [lobbyId, oldRouter] of oldRouters) {
      try {
        const newRouter = await this.createRouter(lobbyId);
        mapping.push({
          lobbyId,
          oldRouterId: oldRouter.id,
          newRouterId: newRouter.id,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error('Failed to recreate router after worker restart', {
          correlation_id,
          lobbyId,
          oldRouterId: oldRouter.id,
          error: { message },
        });
      }
    }

    if (mapping.length > 0) {
      logger.info('Router migration complete', {
        correlation_id,
        migrated: mapping.length,
        mapping,
      });
    }

    if (affectedLobbyIds.length > 0) {
      this.emit('renegotiate', { lobbyIds: affectedLobbyIds, correlation_id });
    }
  }

  private async createRouter(lobbyId: string): Promise<mediasoup.types.Router> {
    const worker = this.supervisor.getWorker();
    const router = await worker.createRouter({
      mediaCodecs: [
        {
          kind: 'audio',
          mimeType: 'audio/opus',
          clockRate: 48000,
          channels: 2,
        },
        {
          kind: 'video',
          mimeType: 'video/VP8',
          clockRate: 90000,
          parameters: {
            'x-google-start-bitrate': 1000,
          },
        },
      ],
    });
    this.routers.set(lobbyId, router);
    logger.info('Created mediasoup router for lobby', { lobbyId });
    return router;
  }

  async getOrCreateRouter(lobbyId: string): Promise<mediasoup.types.Router> {
    let router = this.routers.get(lobbyId);
    if (!router) {
      await this.supervisor.whenReady();
      router = await this.createRouter(lobbyId);
    }
    return router;
  }

  async createTransport(lobbyId: string, userId?: string): Promise<mediasoup.types.WebRtcTransport> {
    const router = await this.getOrCreateRouter(lobbyId);

    const transport = await router.createWebRtcTransport({
      listenIps: [
        {
          ip: '0.0.0.0',
          announcedIp: process.env['MEDIASOUP_ANNOUNCED_IP'] || '127.0.0.1',
        },
      ],
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
      appData: { userId, lobbyId },
    });

    this.transports.set(transport.id, transport);

    transport.on('dtlsstatechange', (dtlsState: mediasoup.types.DtlsState) => {
      if (dtlsState === 'closed') {
        transport.close();
      }
    });

    transport.on('@close', () => {
      this.transports.delete(transport.id);
      logger.info('Transport closed', { extra: { transportId: transport.id, userId, lobbyId } });
      this.emit('transportclosed', { transportId: transport.id, userId, lobbyId });
    });

    this.emit('transportcreated', { transportId: transport.id, userId, lobbyId });

    return transport;
  }

  async connectTransport(transportId: string, dtlsParameters: mediasoup.types.DtlsParameters) {
    const transport = this.transports.get(transportId);
    if (!transport) throw new Error(`Transport ${transportId} not found`);
    await transport.connect({ dtlsParameters });
  }

  async produce(
    lobbyId: string,
    transportId: string, 
    kind: mediasoup.types.MediaKind, 
    rtpParameters: mediasoup.types.RtpParameters,
    appData: Record<string, unknown> = {}
  ): Promise<mediasoup.types.Producer> {
    const transport = this.transports.get(transportId);
    if (!transport) throw new Error(`Transport ${transportId} not found`);

    const producer = await transport.produce({ kind, rtpParameters, appData: { ...appData, lobbyId } });
    this.producers.set(producer.id, producer);

    producer.on('transportclose', () => {
      producer.close();
    });

    producer.on('@close', () => {
      this.producers.delete(producer.id);
      logger.info('Producer closed', { extra: { producerId: producer.id, kind } });
      this.emit('producerclosed', { producerId: producer.id, lobbyId, kind });
    });

    this.emit('newproducer', { producer, lobbyId });

    return producer;
  }

  getProducersForLobby(lobbyId: string): Array<{ id: string; kind: string; userId?: string; appData: Record<string, unknown> }> {
    const results: Array<{ id: string; kind: string; userId?: string; appData: Record<string, unknown> }> = [];
    for (const producer of this.producers.values()) {
      const appData = producer.appData as Record<string, unknown>;
      if (appData['lobbyId'] === lobbyId) {
        results.push({
          id: producer.id,
          kind: producer.kind,
          userId: appData['userId'] as string | undefined,
          appData,
        });
      }
    }
    return results;
  }

  getProducer(producerId: string): mediasoup.types.Producer | undefined {
    return this.producers.get(producerId);
  }

  async consume(
    transportId: string,
    producerId: string,
    rtpCapabilities: mediasoup.types.RtpCapabilities
  ): Promise<mediasoup.types.Consumer> {
    const transport = this.transports.get(transportId);
    if (!transport) throw new Error(`Transport ${transportId} not found`);

    const consumer = await transport.consume({ producerId, rtpCapabilities });

    if (consumer.paused) {
      await consumer.resume();
    }

    consumer.on('transportclose', () => {
      consumer.close();
    });

    consumer.on('@close', () => {
      logger.info('Consumer closed', { extra: { consumerId: consumer.id, producerId } });
    });

    return consumer;
  }

  async getRouterRtpCapabilities(lobbyId: string): Promise<mediasoup.types.RtpCapabilities> {
    const router = await this.getOrCreateRouter(lobbyId);
    return router.rtpCapabilities;
  }
}
