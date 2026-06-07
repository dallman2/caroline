import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import wasm from 'vite-plugin-wasm'
import topLevelAwait from 'vite-plugin-top-level-await'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), wasm(), topLevelAwait(), tailwindcss()],
  resolve: {
    alias: {
      '@caroline/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
      '@caroline/shared/agent': path.resolve(__dirname, '../../packages/shared/src/agent/index.ts'),
      '@caroline/testing': path.resolve(__dirname, '../../packages/testing/src/index.ts'),
    },
  },
  build: {
    target: 'esnext'
  },
  server: {
    port: 5050,
    proxy: {
      '/api': {
        target: 'http://localhost:4050',
        changeOrigin: true,
      },
      '/auth': {
        target: 'http://localhost:4050',
        changeOrigin: true,
      },
    },
  },
})
