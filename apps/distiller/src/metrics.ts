import { Counter, Gauge } from 'prom-client';

export const distillerLlmFailures = new Counter({
  name: 'distiller_llm_failures_total',
  help: 'Total number of LLM call failures in the distiller',
  labelNames: ['reason'],
});

export const distillerBatchesDeadLettered = new Counter({
  name: 'distiller_batches_dead_lettered_total',
  help: 'Total number of distillation batches dead-lettered after max retries',
  labelNames: ['lobby_id'],
});

export const distillerPendingTotal = new Gauge({
  name: 'distiller_pending_total',
  help: 'Number of pending (unacked) entries in the consumer group per lobby',
  labelNames: ['lobby_id'],
});

export const distillerReclaimedTotal = new Counter({
  name: 'distiller_reclaimed_total',
  help: 'Total number of entries reclaimed via XAUTOCLAIM',
});

export const distillerDlqTotal = new Counter({
  name: 'distiller_dlq_total',
  help: 'Total number of entries dead-lettered to the DLQ stream',
  labelNames: ['lobby_id'],
});

export const eventLoopLagMs = new Gauge({
  name: 'distiller_event_loop_lag_p95_ms',
  help: 'p95 event loop lag measured via perf_hooks.monitorEventLoopDelay',
});
