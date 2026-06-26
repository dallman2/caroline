/**
 * Smoke test: distiller prom-client metrics are registered in the default registry.
 * Verifies that distiller_pending_total, distiller_reclaimed_total,
 * and distiller_dlq_total appear in register.metrics() output.
 */
import { describe, it, expect } from 'vitest';
import { register } from 'prom-client';
import {
  distillerPendingTotal,
  distillerReclaimedTotal,
  distillerDlqTotal,
  distillerLlmFailures,
  distillerBatchesDeadLettered,
} from './metrics';

describe('Distiller metrics', () => {
  it('registers distiller_pending_total gauge in prom-client', () => {
    expect(distillerPendingTotal).toBeDefined();
    const hash = (distillerPendingTotal as unknown as Record<string, unknown>).constructor?.name;
    expect(hash).toBe('Gauge');
  });

  it('registers distiller_reclaimed_total counter in prom-client', () => {
    expect(distillerReclaimedTotal).toBeDefined();
  });

  it('registers distiller_dlq_total counter in prom-client', () => {
    expect(distillerDlqTotal).toBeDefined();
  });

  it('registers distiller_llm_failures_total counter (pre-existing)', () => {
    expect(distillerLlmFailures).toBeDefined();
  });

  it('registers distiller_batches_dead_lettered_total counter (pre-existing)', () => {
    expect(distillerBatchesDeadLettered).toBeDefined();
  });

  it('metrics appear in default register.metrics() output', async () => {
    const body = await register.metrics();
    expect(body).toContain('distiller_pending_total');
    expect(body).toContain('distiller_reclaimed_total');
    expect(body).toContain('distiller_dlq_total');
    expect(body).toContain('distiller_llm_failures_total');
    expect(body).toContain('distiller_batches_dead_lettered_total');
  });
});