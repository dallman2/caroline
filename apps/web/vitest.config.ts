import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    exclude: ['e2e/**', 'node_modules/**'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    onConsoleLog: () => false,
  },
  resolve: {
    alias: {
      '@caroline/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@caroline/testing': path.resolve(__dirname, '../../packages/testing/src'),
    },
  },
});
