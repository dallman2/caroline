import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs'],
  dts: false,
  clean: true,
  noExternal: [
    /@caroline\/.*/,
    'express',
    'ioredis',
    'dotenv',
    'assemblyai',
    'prism-media',
    'axios',
    'wavefile',
    'prom-client',
    'ws'
  ],
  external: [
    '@discordjs/opus',
    'ffmpeg-static'
  ],
});
