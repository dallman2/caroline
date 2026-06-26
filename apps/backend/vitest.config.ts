import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    env: {
      DISTILLER_PSK: 'test-secret',
    },
  },
  resolve: {
    alias: {
      '@caroline/distiller': path.resolve(__dirname, '../../apps/distiller/src'),
      '@caroline/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@caroline/testing': path.resolve(__dirname, '../../packages/testing/src'),
    },
  },
});
