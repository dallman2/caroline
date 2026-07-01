/**
 * Real-Seam Contract Test: Audio Worker → Backend Transcription (Seam 1 extended)
 *
 * Exercises the audio-worker → backend transcription seam using:
 *  - Two-instance BlackHole harness (BlackHole 2ch + BlackHole 16ch devices)
 *  - ffmpeg parallel composite-WAV playback via audiotoolbox muxer
 *  - Per-Chrome `caroline:selectedDeviceId` localStorage label → AudioDeviceContext
 *    label→GUID resolver → getUserMedia({audio:{deviceId:{exact:GUID}}})
 *  - Real AssemblyAI StreamingTranscriber (v3) endpoint
 *
 * Skip if ASSEMBLYAI_API_KEY unset OR Chrome not installed OR
 * BlackHole 2ch + 16ch not both present OR ffmpeg not available.
 */
import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..', '..');
const PLAYBOOK_PATH = path.join(REPO_ROOT, 'apps', 'web', 'e2e', 'end-poem-playbook.sh');
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function blackholesPresent(): boolean {
  try {
    const out = execSync('system_profiler SPAudioDataType', { encoding: 'utf-8', timeout: 5000 });
    return /BlackHole[^:\n]*2ch/.test(out) && /BlackHole[^:\n]*16ch/.test(out);
  } catch { return false; }
}

function ffmpegAvailable(): boolean {
  try {
    execSync('which ffmpeg', { stdio: 'pipe', timeout: 5000, encoding: 'utf-8' });
    return true;
  } catch { return false; }
}

const SKIP = !process.env['ASSEMBLYAI_API_KEY']
  || !fs.existsSync(CHROME_PATH)
  || !fs.existsSync(PLAYBOOK_PATH)
  || !blackholesPresent()
  || !ffmpegAvailable();

describe.skipIf(SKIP)('seam: audio-worker → backend transcription (real AssemblyAI + two-BlackHole + ffmpeg harness)', () => {
  it('both BlackHole-fed Chrome instances produce transcripts attributed to distinct speaker UUIDs', () => {
    const stdout = execSync(
      `bash "${PLAYBOOK_PATH}" --pipeline-only`,
      { cwd: REPO_ROOT, timeout: 180_000, encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 }
    );
    const result = JSON.parse(stdout);
    const entries = result.transcript_entries ?? result.transcript?.entries ?? result.transcript ?? [];
    const speakers = new Set(
      entries.map((e: { participantId?: string; speaker?: string }) =>
        e.participantId || e.speaker || '')
    );
    expect(speakers.has('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')).toBe(true);
    expect(speakers.has('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')).toBe(true);
    expect(result.speaker_count).toBeGreaterThanOrEqual(2);
  }, 200_000);
});
