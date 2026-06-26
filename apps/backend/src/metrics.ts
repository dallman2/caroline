import { Counter, Gauge } from 'prom-client';
import { register } from 'prom-client';

register.setDefaultLabels({
  service: 'caroline-backend'
});

export const syncClients = new Gauge({
  name: 'sync_clients',
  help: 'Number of connected sync clients',
  labelNames: ['lobby_id'],
});

export const syncLockWaitSeconds = new Gauge({
  name: 'sync_lock_wait_seconds',
  help: 'Time spent waiting for the per-lobby sync lock',
  labelNames: ['lobby_id'],
});

export const automergeDocSizeBytes = new Gauge({
  name: 'automerge_doc_size_bytes',
  help: 'Serialized size of the Automerge document',
  labelNames: ['lobby_id'],
});

export const distillerApplyFailures = new Counter({
  name: 'distiller_apply_failures_total',
  help: 'Total number of distiller apply failures in backend',
  labelNames: ['lobby_id'],
});

export const sseWriteDrops = new Counter({
  name: 'sse_write_drops_total',
  help: 'Total number of SSE write failures (dropped messages)',
  labelNames: ['lobby_id'],
});

export const mutationsBySource = new Counter({
  name: 'mutations_total',
  help: 'Total mutations applied to whiteboard, by source',
  labelNames: ['source', 'lobby_id'],
});

export const eventLoopLagMs = new Gauge({
  name: 'nodejs_event_loop_lag_p95_ms',
  help: 'p95 event loop lag measured via perf_hooks.monitorEventLoopDelay',
});

export const mediasoupWorkerAlive = new Gauge({
  name: 'mediasoup_worker_alive',
  help: 'Whether the mediasoup worker is alive (1) or degraded (0)',
});

export const mediasoupWorkerRestarts = new Counter({
  name: 'mediasoup_worker_restarts_total',
  help: 'Total number of mediasoup worker restarts',
});
