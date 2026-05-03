import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs'],
  dts: false,
  clean: true,
  noExternal: [
    /@caroline\/.*/, 
    'express', 
    'passport', 
    'passport-google-oauth20', 
    'passport-github2', 
    'jsonwebtoken',
    'pg',
    'drizzle-orm',
    'ioredis',
    '@automerge/automerge',
    'uuid',
    'dotenv',
    'assemblyai',
    'fluent-ffmpeg'
  ],
  external: ['mediasoup'],
});
