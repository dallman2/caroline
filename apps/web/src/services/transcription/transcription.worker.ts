import { pipeline, env } from '@huggingface/transformers';

// Configuration for Transformers.js
env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriptionPipeline: any = null;

/**
 * Initialize the transcription pipeline.
 */
async function initPipeline() {
  if (transcriptionPipeline) return;

  self.postMessage({ type: 'status', status: 'loading', message: 'Loading Whisper model (WebGPU)...' });

  try {
    transcriptionPipeline = await pipeline('automatic-speech-recognition', 'openai/whisper-small', {
      device: 'webgpu',
      dtype: 'fp16', // Use half-precision for WebGPU
    });
    self.postMessage({ type: 'status', status: 'ready', message: 'Whisper model ready.' });
  } catch (error) {
    console.error('Failed to initialize Whisper with WebGPU', error);
    self.postMessage({ type: 'status', status: 'error', message: 'Failed to initialize WebGPU. Fallback to CPU/WebSpeech might be needed.' });
  }
}

self.onmessage = async (event) => {
  const { type, audio } = event.data;

  if (type === 'init') {
    await initPipeline();
  } else if (type === 'process' && audio) {
    if (!transcriptionPipeline) {
      await initPipeline();
    }

    try {
      const startTime = performance.now();
      const result = await transcriptionPipeline(audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        task: 'transcribe',
        return_timestamps: true,
      });
      const duration = performance.now() - startTime;

      self.postMessage({ 
        type: 'result', 
        text: result.text, 
        duration,
        chunks: result.chunks 
      });
    } catch (error) {
      console.error('Transcription error', error);
      self.postMessage({ type: 'error', message: 'Transcription failed.' });
    }
  }
};
