#!/usr/bin/env node
// build-composite-wavs.mjs — Build per-voice composite WAVs from manifest.json.
// Reads the End-Poem manifest, groups turns by voice, and emits two composite
// WAV files with interleaved silence gaps. The composite WAVs are played to
// BlackHole devices via naudiodon (dual-stream PortAudio), captured by Chrome
// via real getUserMedia({audio:{deviceId:{exact}}}) — the normal mic path.
//
// Usage:
//   node apps/web/e2e/build-composite-wavs.mjs \
//     --manifest apps/web/public/test-assets/end-poem/manifest.json \
//     --out-dir apps/web/public/test-assets/end-poem \
//     --gap-ms 500

import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWavSamples, writeWav, generateSilence } from './wav-helpers.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { manifest: '', outDir: '', gapMs: 500 };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--manifest' && i + 1 < argv.length) args.manifest = argv[++i];
    else if (argv[i] === '--out-dir' && i + 1 < argv.length) args.outDir = argv[++i];
    else if (argv[i] === '--gap-ms' && i + 1 < argv.length) args.gapMs = parseInt(argv[++i], 10);
  }
  return args;
}

async function interleaveSamples(turns, manifestDir, gapMs, voice) {
  const sampleRate = 16000;
  const chunks = [];
  let totalDurationMs = 0;

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];

    if (turn.voice === voice) {
      // Play this voice's turn
      const wavPath = resolve(manifestDir, turn.file);
      const { samples } = readWavSamples(await readFile(wavPath));
      chunks.push(samples);
      totalDurationMs += turn.durationMs;
    } else {
      // Silence for the opposite voice's turn + gap
      const silence = generateSilence(turn.durationMs + gapMs, sampleRate);
      chunks.push(silence);
      totalDurationMs += turn.durationMs + gapMs;
    }
  }

  // Concatenate all chunks
  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const result = new Int16Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }

  return { samples: result, totalDurationMs };
}

async function main() {
  const args = parseArgs(process.argv);

  if (!args.manifest || !args.outDir) {
    console.error('Usage: build-composite-wavs.mjs --manifest <path> --out-dir <path> [--gap-ms <ms>]');
    process.exit(1);
  }

  const manifestPath = resolve(args.manifest);
  const outDir = resolve(args.outDir);
  const gapMs = args.gapMs;

  const manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
  const turns = manifest.turns;
  const manifestDir = resolve(manifestPath, '..');

  // Build Voice 1 composite
  console.error(`Building voice-1-composite.wav (${turns.length} turns, ${gapMs}ms gap)...`);
  const { samples: v1Samples, totalDurationMs: v1Duration } = await interleaveSamples(turns, manifestDir, gapMs, 1);
  const v1Wav = writeWav(v1Samples);
  const v1Path = resolve(outDir, 'voice-1-composite.wav');
  await writeFile(v1Path, v1Wav);
  const v1DurationS = (v1Duration / 1000).toFixed(1);
  console.error(`  voice-1-composite.wav: ${(v1Wav.length / 1024).toFixed(1)} KB, ${v1DurationS}s`);
  console.log(v1Path);

  // Build Voice 2 composite
  console.error(`Building voice-2-composite.wav (${turns.length} turns, ${gapMs}ms gap)...`);
  const { samples: v2Samples, totalDurationMs: v2Duration } = await interleaveSamples(turns, manifestDir, gapMs, 2);
  const v2Wav = writeWav(v2Samples);
  const v2Path = resolve(outDir, 'voice-2-composite.wav');
  await writeFile(v2Path, v2Wav);
  const v2DurationS = (v2Duration / 1000).toFixed(1);
  console.error(`  voice-2-composite.wav: ${(v2Wav.length / 1024).toFixed(1)} KB, ${v2DurationS}s`);
  console.log(v2Path);

  console.error('Composite WAVs built successfully.');
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
