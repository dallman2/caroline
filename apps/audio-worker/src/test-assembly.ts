import './env';
import fs from 'fs';
import path from 'path';
import { AssemblyAIProvider } from './AssemblyAIProvider';
import { logger } from '@caroline/shared';

async function main() {
  const apiKey = process.env['ASSEMBLYAI_API_KEY'];
  if (!apiKey) {
    console.error('ASSEMBLYAI_API_KEY is not set');
    process.exit(1);
  }

  const audioPath = process.argv[2] || path.join(process.cwd(), '../../test-audio.wav');
  if (!fs.existsSync(audioPath)) {
    console.error(`Audio file not found: ${audioPath}`);
    process.exit(1);
  }

  console.log(`Reading audio file: ${audioPath}`);
  const audioBuffer = fs.readFileSync(audioPath);
  
  const provider = new AssemblyAIProvider(apiKey);
  console.log('Starting transcription...');
  
  const startTime = Date.now();
  const utterances = await provider.transcribeChunk(
    audioBuffer,
    'test-lobby',
    'test-participant'
  );
  const duration = (Date.now() - startTime) / 1000;

  console.log(`Transcription finished in ${duration}s`);
  if (utterances.length === 0) {
    console.log('No utterances returned.');
  } else {
    utterances.forEach((u, i) => {
      console.log(`[${i}] Confidence: ${u.confidence.toFixed(2)} | Text: ${u.text}`);
    });
  }
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
