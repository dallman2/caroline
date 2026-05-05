import * as mediasoup from 'mediasoup';
import { Worker, Router, WebRtcTransport, Producer, DtlsParameters, MediaKind, RtpParameters } from 'mediasoup/node/lib/types';
import { logger } from '@caroline/shared';
import os from 'os';
import { EventEmitter } from 'events';

export class WebRtcService extends EventEmitter {
  private workers: Worker[] = [];
  private nextWorkerIndex = 0;
  private routers: Map<string, Router> = new Map(); // lobbyId -> Router
  private transports: Map<string, WebRtcTransport> = new Map(); // transportId -> Transport
  private producers: Map<string, Producer> = new Map(); // producerId -> Producer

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
        rtcMaxPort: 40050,
      });

      worker.on('died', () => {
        logger.error('mediasoup worker died, exiting in 2 seconds...', {
          extra: { pid: worker.pid }
        });
        setTimeout(() => process.exit(1), 2000);
      });

      this.workers.push(worker);
    }
  }

  private getNextWorker(): Worker {
    if (this.workers.length === 0) {
        throw new Error('No mediasoup workers available. Did you call init()?');
    }
    const worker = this.workers[this.nextWorkerIndex];
    this.nextWorkerIndex = (this.nextWorkerIndex + 1) % this.workers.length;
    return worker;
  }

  async getOrCreateRouter(lobbyId: string): Promise<Router> {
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
        ],
      });
      this.routers.set(lobbyId, router);
      logger.info(`Created router for lobby ${lobbyId}`, { extra: { lobbyId, routerId: router.id } });
    }
    return router;
  }

  async createTransport(lobbyId: string): Promise<WebRtcTransport> {
    const router = await this.getOrCreateRouter(lobbyId);
    const transport = await router.createWebRtcTransport({
      listenIps: [
        {
          ip: process.env.MEDIASOUP_LISTEN_IP || '0.0.0.0',
          announcedIp: process.env.MEDIASOUP_ANNOUNCED_IP,
        },
      ],
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
    });

    this.transports.set(transport.id, transport);

    transport.on('dtlsstatechange', (dtlsState) => {
      if (dtlsState === 'closed') {
        transport.close();
      }
    });

    transport.on('@close', () => {
      this.transports.delete(transport.id);
      logger.info(`Transport closed`, { extra: { transportId: transport.id, lobbyId } });
    });

    return transport;
  }

  async connectTransport(transportId: string, dtlsParameters: DtlsParameters): Promise<void> {
    const transport = this.transports.get(transportId);
    if (!transport) {
      throw new Error(`Transport with id ${transportId} not found`);
    }
    await transport.connect({ dtlsParameters });
  }

  async produce(
    lobbyId: string,
    transportId: string, 
    kind: MediaKind, 
    rtpParameters: RtpParameters, 
    appData: Record<string, unknown> = {}
  ): Promise<Producer> {
    const transport = this.transports.get(transportId);
    if (!transport) {
      throw new Error(`Transport with id ${transportId} not found`);
    }

    const producer = await transport.produce({ kind, rtpParameters, appData });
    this.producers.set(producer.id, producer);

    logger.info(`Emitting newproducer event`, { 
        extra: { producerId: producer.id, kind: producer.kind, lobbyId } 
    });
    this.emit('newproducer', { producer, lobbyId, transportId });

    producer.on('transportclose', () => {
      producer.close();
    });

    producer.on('@close', () => {
      this.producers.delete(producer.id);
      logger.info(`Producer closed`, { extra: { producerId: producer.id, transportId } });
    });

    return producer;
  }

  async getRouterRtpCapabilities(lobbyId: string): Promise<mediasoup.types.RtpCapabilities> {
    const router = await this.getOrCreateRouter(lobbyId);
    return router.rtpCapabilities;
  }
}
