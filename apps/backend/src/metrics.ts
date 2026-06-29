import { Counter, Gauge, Histogram, register, collectDefaultMetrics } from 'prom-client';

register.setDefaultLabels({
  service: 'caroline-backend'
});

collectDefaultMetrics({ prefix: 'nodejs_' });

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

export const sseBroadcastLatencyMs = new Histogram({
  name: 'sse_broadcast_latency_ms',
  help: 'SSE broadcast latency from enqueue to write completion',
  labelNames: ['event'],
  buckets: [1, 5, 10, 50, 100, 500, 1000],
});

export const transcriptionPipelineSetupFailures = new Counter({
  name: 'transcription_pipeline_setup_failures_total',
  help: 'Total number of handleAudioProducer failures, by reason',
  labelNames: ['reason'],
});

export const transcriptEntriesProduced = new Counter({
  name: 'transcript_entries_produced_total',
  help: 'Total number of transcript entries produced (SSE-broadcast utterances), by lobby_id',
  labelNames: ['lobby_id'],
});

export const transcriptionProducerClosedMidrun = new Counter({
  name: 'transcription_producer_closed_midrun_total',
  help: 'Total number of mid-run producer closes (pipe teardown), by lobby_id',
  labelNames: ['lobby_id'],
});
