#!/usr/bin/env node
// play-composite-wavs.mjs — Play two composite WAVs to named BlackHole devices
// via ffmpeg audiotoolbox output in parallel (replaces naudiodon).
//
// Usage:
//   node apps/web/e2e/play-composite-wavs.mjs \
//     --voice-1 <path-to-voice-1-composite.wav> \
//     --device-1 "BlackHole 2ch" \
//     --voice-2 <path-to-voice-2-composite.wav> \
//     --device-2 "BlackHole 16ch"

import { spawn, execSync } from 'node:child_process';
import { resolve } from 'node:path';

function parseArgs(argv) {
  const args = { voice1: '', device1: '', voice2: '', device2: '' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--voice-1' && i + 1 < argv.length) args.voice1 = argv[++i];
    else if (argv[i] === '--device-1' && i + 1 < argv.length) args.device1 = argv[++i];
    else if (argv[i] === '--voice-2' && i + 1 < argv.length) args.voice2 = argv[++i];
    else if (argv[i] === '--device-2' && i + 1 < argv.length) args.device2 = argv[++i];
  }
  return args;
}

// enumerateAudioToolboxDevices runs ffmpeg to list CoreAudio output devices.
// Returns parsed entries: [{ index: number, name: string, uid: string }].
// Accepts an optional `spawnOverride` for test mocking.
export function enumerateAudioToolboxDevices(spawnOverride) {
  const sp = spawnOverride || spawn;
  const ffmpeg = 'ffmpeg';

  const out = sp(ffmpeg, [
    '-hide_banner',
    '-f', 'lavfi', '-i', 'anullsrc',
    '-f', 'audiotoolbox', '-list_devices', 'true',
    '-t', '0',
    '/dev/null',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let stderr = '';
  out.stderr.setEncoding('utf-8');
  out.stderr.on('data', (chunk) => { stderr += chunk; });

  return new Promise((resolve, reject) => {
    out.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-200)}`));
      const devices = [];
      const re = /\[AudioToolbox[^\]]*\]\s*\[(\d+)\]\s+(.+?),/g;
      let m;
      while ((m = re.exec(stderr)) !== null) {
        devices.push({ index: parseInt(m[1], 10), name: m[2].trim() });
      }
      resolve(devices);
    });
    out.on('error', reject);
  });
}

// resolveDevices maps device name arguments to ffmpeg device indices
// by enumerating CoreAudio output devices via ffmpeg.
// Accepts an optional `spawnOverride` for test mocking.
export async function resolveDevices(args, spawnOverride) {
  const devices = await enumerateAudioToolboxDevices(spawnOverride);

  const dev1 = devices.find(d =>
    d.name === args.device1 || d.name.includes(args.device1) || args.device1.includes(d.name)
  );
  const dev2 = devices.find(d =>
    d.name === args.device2 || d.name.includes(args.device2) || args.device2.includes(d.name)
  );

  if (!dev1 || !dev2) {
    const names = devices.map(d => d.name).join(', ');
    throw new Error(`Device not found: ${!dev1 ? args.device1 : args.device2}. Available: ${names}`);
  }
  return { dev1, dev2 };
}

// playPair spawns two ffmpeg subprocesses, each playing a WAV to its
// assigned BlackHole device via the audiotoolbox muxer.
// Returns the two ChildProcess objects so the caller can wait/kill.
// Accepts an optional `spawnOverride` for test mocking.
export function playPair(voice1Path, dev1, voice2Path, dev2, spawnOverride) {
  const sp = spawnOverride || spawn;
  const ffmpeg = 'ffmpeg';

  const child1 = sp(ffmpeg, [
    '-hide_banner', '-y',
    '-i', voice1Path,
    '-ac', '2',
    '-f', 'audiotoolbox', '-audio_device_index', String(dev1.index),
    '/dev/null',
  ], { stdio: 'ignore' });

  const child2 = sp(ffmpeg, [
    '-hide_banner', '-y',
    '-i', voice2Path,
    '-ac', '2',
    '-f', 'audiotoolbox', '-audio_device_index', String(dev2.index),
    '/dev/null',
  ], { stdio: 'ignore' });

  return { child1, child2 };
}

async function main() {
  const args = parseArgs(process.argv);

  if (!args.voice1 || !args.device1 || !args.voice2 || !args.device2) {
    console.error('Usage: play-composite-wavs.mjs --voice-1 <wav> --device-1 <name> --voice-2 <wav> --device-2 <name>');
    process.exit(1);
  }

  // Check ffmpeg is available
  try {
    execSync('which ffmpeg', { stdio: 'pipe', timeout: 5000 });
  } catch {
    console.error('ffmpeg not found — install via `brew install ffmpeg`');
    process.exit(2);
  }

  const { dev1, dev2 } = await resolveDevices(args);

  const voice1Path = resolve(args.voice1);
  const voice2Path = resolve(args.voice2);

  console.error(`Playing voice-1 (${voice1Path}) → "${args.device1}" (index=${dev1.index})`);
  console.error(`Playing voice-2 (${voice2Path}) → "${args.device2}" (index=${dev2.index})`);

  const { child1, child2 } = playPair(voice1Path, dev1, voice2Path, dev2);

  const cleanup = () => {
    try { child1.kill('SIGTERM'); } catch {}
    try { child2.kill('SIGTERM'); } catch {}
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  return new Promise((resolve, reject) => {
    let exited = 0;
    let firstError = null;

    const onClose = (label, code) => {
      exited++;
      if (code !== 0 && code !== null) {
        firstError = firstError || new Error(`ffmpeg ${label} exited with code ${code}`);
      }
      if (exited === 2) {
        if (firstError) reject(firstError);
        else resolve();
      }
    };

    child1.on('close', (code) => onClose('voice-1', code));
    child1.on('error', (err) => { firstError = firstError || err; });
    child2.on('close', (code) => onClose('voice-2', code));
    child2.on('error', (err) => { firstError = firstError || err; });
  });
}

export const _isMain = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('play-composite-wavs.mjs');

if (_isMain) {
  main().catch((err) => {
    console.error('ERROR:', err.message);
    process.exit(1);
  });
}
