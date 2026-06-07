import * as mediasoup from 'mediasoup';
import { logger } from '@caroline/shared';
import os from 'os';
import { EventEmitter } from 'events';

export class WebRtcService extends EventEmitter {
  private workers: mediasoup.types.Worker[] = [];
  private routers: Map<string, mediasoup.types.Router> = new Map();
  private transports: Map<string, mediasoup.types.WebRtcTransport> = new Map();
  private producers: Map<string, mediasoup.types.Producer> = new Map();
  private nextWorkerIdx = 0;

  constructor() {
    super();
  }

  async init() {
    const numWorkers = os.cpus().length;
    logger.info(`Initializing ${numWorkers} mediasoup workers`);

    for (let i = 0; i < numWorkers; i++) {
      const worker = await mediasoup.createWorker({
        logLevel: 'warn',
        rtcMinPort: 40000,
        rtcMaxPort: 40100,
      });

      worker.on('died', () => {
        logger.error('mediasoup worker died, exiting...', { workerId: worker.pid });
        process.exit(1);
      });

      this.workers.push(worker);
    }
  }

  private getNextWorker(): mediasoup.types.Worker {
    const worker = this.workers[this.nextWorkerIdx];
    if (!worker) throw new Error('No mediasoup workers available');
    this.nextWorkerIdx = (this.nextWorkerIdx + 1) % this.workers.length;
    return worker;
  }

  async getOrCreateRouter(lobbyId: string): Promise<mediasoup.types.Router> {
    let router = this.routers.get(lobbyId);
    if (!router) {
      const worker = this.getNextWorker();
      router = await worker.createRouter({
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

    // Notify listeners about the new producer (e.g., the TranscriptionService)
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
