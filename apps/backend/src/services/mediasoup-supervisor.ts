import * as mediasoup from 'mediasoup';
import * as crypto from 'node:crypto';
import { logger } from '@caroline/shared';
import { EventEmitter } from 'events';
import { mediasoupWorkerAlive, mediasoupWorkerRestarts } from '../metrics';

const MAX_RESTARTS = 3;
const RESTART_WINDOW_MS = 60_000;

export interface SupervisorRestartedPayload {
  correlation_id: string;
}

export interface SupervisorDegradedPayload {
  correlation_id: string;
  restartCount: number;
}

export class MediasoupSupervisor extends EventEmitter {
  private worker: mediasoup.types.Worker | null = null;
  private alive = false;
  private initialized = false;
  private restartTimestamps: number[] = [];
  private restartResolve: (() => void) | null = null;
  private restartPromise: Promise<void> | null = null;

  async init(opts?: { rtcMinPort?: number; rtcMaxPort?: number }): Promise<void> {
    this.initialized = true;
    await this.createWorker(opts);
  }

  private async createWorker(opts?: { rtcMinPort?: number; rtcMaxPort?: number }): Promise<void> {
    this.worker = await mediasoup.createWorker({
      logLevel: 'warn',
      rtcMinPort: opts?.rtcMinPort ?? 40000,
      rtcMaxPort: opts?.rtcMaxPort ?? 40100,
    });

    this.alive = true;
    mediasoupWorkerAlive.set(1);

    this.worker.on('died', () => {
      const correlation_id = crypto.randomUUID();

      logger.error('mediasoup worker died', {
        workerPid: this.worker?.pid,
        correlation_id,
      });
      mediasoupWorkerRestarts.inc();
      this.alive = false;
      mediasoupWorkerAlive.set(0);

      void this.tryRestart(correlation_id);
    });

    logger.info('mediasoup worker created', { workerPid: this.worker.pid });
  }

  private beginRestart(): Promise<void> {
    if (!this.restartPromise) {
      this.restartPromise = new Promise<void>((resolve) => {
        this.restartResolve = resolve;
      });
    }
    return this.restartPromise;
  }

  private endRestart(): void {
    if (this.restartResolve) {
      this.restartResolve();
      this.restartResolve = null;
      this.restartPromise = null;
    }
  }

  private async tryRestart(correlation_id: string): Promise<void> {
    this.beginRestart();

    const now = Date.now();
    this.restartTimestamps.push(now);
    this.restartTimestamps = this.restartTimestamps.filter(
      (t) => now - t < RESTART_WINDOW_MS,
    );

    if (this.restartTimestamps.length > MAX_RESTARTS) {
      logger.error(
        'mediasoup restart storm — exceeded max restarts in window, entering degraded mode',
        {
          correlation_id,
          restartCount: this.restartTimestamps.length,
          windowMs: RESTART_WINDOW_MS,
        },
      );
      this.endRestart();
      this.emit('degraded', {
        correlation_id,
        restartCount: this.restartTimestamps.length,
      } satisfies SupervisorDegradedPayload);
      return;
    }

    try {
      await this.createWorker();
      this.endRestart();
      this.emit('restarted', {
        correlation_id,
      } satisfies SupervisorRestartedPayload);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error('Failed to restart mediasoup worker', {
        correlation_id,
        error: { message },
      });
      this.endRestart();
      this.emit('degraded', {
        correlation_id,
        restartCount: this.restartTimestamps.length,
      } satisfies SupervisorDegradedPayload);
    }
  }

  getWorker(): mediasoup.types.Worker {
    if (!this.worker || !this.alive) {
      throw new Error('mediasoup worker not available');
    }
    return this.worker;
  }

  getHealth(): 'healthy' | 'degraded' {
    if (!this.initialized) return 'healthy';
    return this.alive ? 'healthy' : 'degraded';
  }

  whenReady(): Promise<void> {
    if (this.alive && this.worker) return Promise.resolve();
    if (this.restartPromise) return this.restartPromise;
    return Promise.resolve();
  }

  async shutdown(): Promise<void> {
    if (this.worker) {
      this.worker.removeAllListeners('died');
      this.worker.close();
      this.worker = null;
    }
    this.alive = false;
    mediasoupWorkerAlive.set(0);
    this.endRestart();
    logger.info('mediasoup supervisor shut down');
  }
}
