#!/usr/bin/env node
// generate.mjs — TTS generation script for End Poem test dataset.
// Reads transcript.json, generates per-turn WAV files using macOS `say`,
// converts to 16kHz/16-bit/mono PCM WAV via ffmpeg, and produces manifest.json.
//
// Output 16 kHz mono PCM. Chrome's WebRTC encoder resamples to 48 kHz Opus
// automatically — no need to generate 48 kHz source files. 16 kHz files are
// 3x smaller, keeping well within Chrome Runtime.evaluate expression limits
// (~2 MB) when embedded as base64 by the CDP bridge.
// See Docs/architecture/audio-topology.html §2 "Fixed 48kHz Sample Rate".
//
// Prerequisites:
//   macOS `say` — built-in (Voice 1: Samantha, Voice 2: Daniel)
//   ffmpeg — brew install ffmpeg
//   ffprobe — bundled with ffmpeg
//
// Usage:
//   node apps/web/test-assets/end-poem/generate.mjs

import { execSync, execFileSync } from 'child_process';
import { statSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { basename, join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..', '..', '..', '..');
const PUBLIC_DIR = join(REPO_ROOT, 'apps', 'web', 'public', 'test-assets', 'end-poem');
const TRANSCRIPT_PATH = join(__dirname, 'transcript.json');
const TRANSCRIPT_SHORT_PATH = join(__dirname, 'transcript-short.json');
const MANIFEST_PATH = join(PUBLIC_DIR, 'manifest.json');
const MANIFEST_LONG_PATH = join(PUBLIC_DIR, 'manifest-long.json');

const VOICE_1 = process.env['END_POEM_VOICE_1'] || 'Samantha';
const VOICE_2 = process.env['END_POEM_VOICE_2'] || 'Daniel';

function pad(n) {
  return String(n).padStart(3, '0');
}

function cmdExists(name) {
  try {
    execFileSync('which', [name], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function voiceAvailable(name) {
  try {
    const out = execSync('say -v ?', { encoding: 'utf8' });
    return out.split('\n').some(line => line.trim().startsWith(name + ' '));
  } catch {
    return false;
  }
}

function checkPrereqs() {
  const errors = [];
  if (!cmdExists('say')) {
    errors.push('macOS `say` command not found');
  }
  if (!cmdExists('ffmpeg')) {
    errors.push('`ffmpeg` not found — install with: brew install ffmpeg');
  }
  if (!cmdExists('ffprobe')) {
    errors.push('`ffprobe` not found — install with: brew install ffmpeg');
  }
  if (!voiceAvailable(VOICE_1)) {
    console.warn(`WARNING: Voice '${VOICE_1}' not installed. Download in System Preferences → Accessibility → Spoken Content → Manage Voices.`);
    console.warn('    Falling back to system default for Voice 1.');
  }
  if (!voiceAvailable(VOICE_2)) {
    console.warn(`WARNING: Voice '${VOICE_2}' not installed. Download in System Preferences → Accessibility → Spoken Content → Manage Voices.`);
    console.warn('    Falling back to system default for Voice 2.');
  }
  if (errors.length > 0) {
    console.error('PREREQUISITES FAILED:');
    errors.forEach(e => console.error('  - ' + e));
    process.exit(1);
  }
}

function sayToAiff(text, outputPath, voice) {
  const tmpTxt = '/tmp/end-poem-turn.txt';
  writeFileSync(tmpTxt, text, 'utf8');
  try {
    execFileSync('say', ['-v', voice, '-o', outputPath, '-f', tmpTxt], { stdio: 'inherit' });
  } catch (e) {
    throw new Error(`say failed for voice ${voice}: ${e.message}`);
  }
}

function aiffToWav(aiffPath, wavPath) {
  try {
    execFileSync('ffmpeg', [
      '-i', aiffPath,
      '-acodec', 'pcm_s16le',
      '-ar', '16000',
      '-ac', '1',
      '-y',
      wavPath,
    ], { stdio: 'pipe' });
  } catch (e) {
    throw new Error(`ffmpeg conversion failed: ${e.message}`);
  }
}

function getDuration(wavPath) {
  try {
    const out = execFileSync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'csv=p=0',
      wavPath,
    ], { encoding: 'utf8' });
    const seconds = parseFloat(out.trim());
    if (isNaN(seconds) || seconds <= 0) {
      throw new Error(`Invalid duration: "${out.trim()}"`);
    }
    return Math.round(seconds * 1000);
  } catch (e) {
    throw new Error(`ffprobe failed: ${e.message}`);
  }
}

function main() {
  checkPrereqs();

  if (!existsSync(TRANSCRIPT_PATH)) {
    console.error(`transcript.json not found at: ${TRANSCRIPT_PATH}`);
    process.exit(1);
  }

  const transcript = JSON.parse(readFileSync(TRANSCRIPT_PATH, 'utf8'));
  console.log(`Loaded ${transcript.length} turns from transcript.json`);

  if (!existsSync(PUBLIC_DIR)) {
    mkdirSync(PUBLIC_DIR, { recursive: true });
  }

  const manifest = { turns: [] };
  let failed = 0;

  for (const turn of transcript) {
    const voice = turn.voice === 1 ? VOICE_1 : VOICE_2;
    const turnStr = pad(turn.turn);
    const aiffPath = `/tmp/end-poem-turn-${turnStr}.aiff`;
    const wavName = `turn-${turnStr}-voice-${turn.voice}.wav`;
    const wavPath = join(PUBLIC_DIR, wavName);

    console.log(`Turn ${turn.turn}: Voice ${turn.voice} (${voice}) — "${turn.text.slice(0, 60)}..."`);

    try {
      sayToAiff(turn.text, aiffPath, voice);
      aiffToWav(aiffPath, wavPath);
      const durationMs = getDuration(wavPath);
      const sizeKb = Math.round(statSync(wavPath).size / 1024);

      manifest.turns.push({
        file: wavName,
        voice: turn.voice,
        durationMs,
        sizeKb,
      });

      console.log(`  → ${wavName} — ${durationMs}ms, ${sizeKb}KB`);
    } catch (e) {
      console.error(`  ✗ FAILED: ${e.message}`);
      failed++;
    }
  }

  if (failed > 0) {
    console.error(`\n${failed} turn(s) failed to generate. Fix errors and re-run.`);
  }

  // Write full (long) manifest — 76 turns
  writeFileSync(MANIFEST_LONG_PATH, JSON.stringify(manifest, null, 2));
  console.log(`\nLong manifest written: ${MANIFEST_LONG_PATH}`);
  console.log(`Total turns: ${manifest.turns.length}`);
  console.log(`Total duration: ${Math.round(manifest.turns.reduce((s, t) => s + t.durationMs, 0) / 1000)}s`);
  console.log(`Total size: ${Math.round(manifest.turns.reduce((s, t) => s + (t.sizeKb || 0), 0) / 1024)}MB`);

  // Derive short manifest (default, ~25 turns) from transcript-short.json
  if (existsSync(TRANSCRIPT_SHORT_PATH)) {
    const shortTurnNums = new Set(
      JSON.parse(readFileSync(TRANSCRIPT_SHORT_PATH, 'utf8')).map(t => t.turn)
    );
    const shortManifest = {
      turns: manifest.turns.filter(t => {
        const turnNum = parseInt(t.file.split('-')[1]);
        return shortTurnNums.has(turnNum);
      }),
    };
    writeFileSync(MANIFEST_PATH, JSON.stringify(shortManifest, null, 2));
    console.log(`Short manifest written: ${MANIFEST_PATH}`);
    console.log(`Short turns: ${shortManifest.turns.length}`);
    console.log(`Short duration: ${Math.round(shortManifest.turns.reduce((s, t) => s + t.durationMs, 0) / 1000)}s`);
  } else {
    console.log(`Note: ${TRANSCRIPT_SHORT_PATH} not found — using long manifest as default`);
    writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  }

  if (failed > 0) {
    process.exit(1);
  }
}

main();
