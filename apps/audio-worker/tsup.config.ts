import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs'],
  dts: false,
  clean: true,
  noExternal: [
    /@caroline\/.*/
  ],
  external: [
    'express',
    'ioredis',
    'dotenv',
    'assemblyai',
    'prism-media',
    'axios',
    '@discordjs/opus'
  ],
});
