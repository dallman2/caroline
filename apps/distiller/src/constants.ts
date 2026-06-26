import os from 'os';

export const GROUP_NAME = 'distiller';
export const WORKER_ID = `distiller-${os.hostname()}-${process.pid}`;
export const XAUTOCLAIM_IDLE_MS = 30_000;
export const MAX_DELIVERY_COUNT = 3;
export const BATCH_COUNT = 100;
export const BLOCK_MS = 5000;
