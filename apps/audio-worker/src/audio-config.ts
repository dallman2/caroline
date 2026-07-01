const envInt = (name: string, fallback: number) => {
  const v = process.env[name];
  return v ? parseInt(v, 10) : fallback;
};

export const AUDIO_CONFIG = {
  opus: {
    sampleRate: envInt('OPUS_SAMPLE_RATE', 48000),
    channels: envInt('OPUS_CHANNELS', 2),
    frameDurationMs: envInt('OPUS_FRAME_DURATION_MS', 20),
  },
  output: {
    sampleRate: envInt('TRANSCRIPTION_SAMPLE_RATE', 16000),
    channels: 1,
    bitDepth: 16 as const,
  },
  streamingSpeechModel: process.env['ASSEMBLYAI_SPEECH_MODEL'] || 'universal-streaming-english',
};

export const OPUS_FRAME_SIZE =
  (AUDIO_CONFIG.opus.sampleRate * AUDIO_CONFIG.opus.frameDurationMs) / 1000;

export const DOWNSAMPLE_FACTOR =
  AUDIO_CONFIG.opus.sampleRate / AUDIO_CONFIG.output.sampleRate;

export const BYTES_PER_INPUT_SAMPLE =
  AUDIO_CONFIG.opus.channels * (AUDIO_CONFIG.output.bitDepth / 8);

export const DOWNSAMPLE_STRIDE = DOWNSAMPLE_FACTOR * BYTES_PER_INPUT_SAMPLE;
