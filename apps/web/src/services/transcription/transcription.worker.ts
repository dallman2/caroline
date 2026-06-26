/* eslint-disable no-restricted-syntax */
import { pipeline, env } from '@huggingface/transformers';

// Configuration for Transformers.js
env.allowLocalModels = false;
env.useBrowserCache = true;

type TransformerPipeline = (...args: unknown[]) => Promise<unknown>;
let transcriptionPipeline: TransformerPipeline | null = null;
let isInitializing = false;
let isProcessing = false;
let language = 'en';
let lastProgress = -1;

// Rolling buffer configuration
const SAMPLE_RATE = 16000;
const BUFFER_DURATION_S = 12;
const MAX_BUFFER_SIZE = SAMPLE_RATE * BUFFER_DURATION_S;
const STABLE_THRESHOLD_S = 5; 
const SILENCE_RESET_THRESHOLD_S = 2.5; // Clear buffer after 2.5s of silence
const INFERENCE_FREQ_SAMPLES = SAMPLE_RATE * 1.0; // Run inference every 1s of new audio

let audioBuffer = new Float32Array(0);
let totalSamplesProcessed = 0;
let lastFinalizedTimestamp = 0;
let continuousSilenceSamples = 0;
let samplesSinceLastInference = 0;

/**
 * Initialize the transcription pipeline.
 */
async function initPipeline() {
  if (transcriptionPipeline || isInitializing) return;
  isInitializing = true;

  self.postMessage({ type: 'status', status: 'loading', message: 'Loading Whisper model (WebGPU)...' });

  try {
    transcriptionPipeline = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small', {
      device: 'webgpu',
      dtype: 'fp16', 
      progress_callback: (info: Record<string, unknown>) => {
        if (info['status'] === 'progress') {
          const progress = Math.round(info['progress'] as number);
          if (progress >= lastProgress + 10 || progress === 100) {
            lastProgress = progress;
            self.postMessage({ 
              type: 'status', 
              status: 'loading', 
              message: `Downloading model: ${info['file']} (${progress}%)`,
              progress: info['progress']
            });
          }
        }
      }
    }) as TransformerPipeline;
    self.postMessage({ type: 'status', status: 'ready', message: 'Whisper model ready.' });
  } catch (error) {
    console.error('Failed to initialize Whisper with WebGPU', error);
    self.postMessage({ type: 'status', status: 'error', message: 'Failed to initialize WebGPU.' });
  } finally {
    isInitializing = false;
  }
}

self.onmessage = async (event) => {
  const { type, audio, language: lang } = event.data as { type: string; audio?: Float32Array; language?: string };

  if (type === 'init') {
    await initPipeline();
  } else if (type === 'config' && lang) {
    language = lang;
  } else if (type === 'finalize') {
    if (transcriptionPipeline && audioBuffer.length > 0) {
      const result = await transcriptionPipeline(audioBuffer, {
        language: language,
        task: 'transcribe',
      }) as { text: string };
      self.postMessage({ type: 'final_result', text: result.text });
    }
  } else if (type === 'process' && audio) {
    updateBuffer(audio);
    samplesSinceLastInference += audio.length;

    const pipeline_ref = transcriptionPipeline;
    if (!pipeline_ref || isProcessing || samplesSinceLastInference < INFERENCE_FREQ_SAMPLES) {
      return;
    }

    // 1. Hardware Noise Gate (VAD)
    let sum = 0;
    for (let i = 0; i < audio.length; i++) {
      const sample = audio[i];
      if (sample !== undefined) sum += sample * sample;
    }
    const rms = Math.sqrt(sum / audio.length);
    
    if (rms < 0.015) { // Increased threshold to ignore hum
      continuousSilenceSamples += audio.length;
      if (continuousSilenceSamples > SAMPLE_RATE * SILENCE_RESET_THRESHOLD_S) {
        if (audioBuffer.length > 0) {
          console.log('[Worker] Silence detected, clearing buffer.');
          audioBuffer = new Float32Array(0);
        }
      }
      return;
    }
    
    continuousSilenceSamples = 0;
    samplesSinceLastInference = 0;
    isProcessing = true;

    try {
      // 2. DC-Offset Removal & Normalization
      const processedBuffer = new Float32Array(audioBuffer.length);
      let maxAmp = 0;
      let avgValue = 0;
      
      // Calculate DC offset (average value)
      for (let i = 0; i < audioBuffer.length; i++) {
          const val = audioBuffer[i];
          if (val !== undefined) avgValue += val;
      }
      avgValue /= audioBuffer.length;

      for (let i = 0; i < audioBuffer.length; i++) {
        const raw = audioBuffer[i];
        if (raw !== undefined) {
            const val = raw - avgValue; // Remove DC offset
            processedBuffer[i] = val;
            const abs = Math.abs(val);
            if (abs > maxAmp) maxAmp = abs;
        }
      }

      // Normalize if signal is strong enough, otherwise don't boost noise
      if (maxAmp > 0.02) {
        for (let i = 0; i < processedBuffer.length; i++) {
          const val = processedBuffer[i];
          if (val !== undefined) processedBuffer[i] = val / maxAmp;
        }
      }

      const startTime = performance.now();
      
      // 3. Tighter Inference with No-Speech Detection
      const result = await pipeline_ref(processedBuffer, {
        language: language,
        task: 'transcribe',
        return_timestamps: true,
        do_sample: false,
        temperature: 0,
        repetition_penalty: 1.2,
        no_repeat_ngram_size: 3,
        // Whisper-specific no-speech detection
        no_speech_threshold: 0.6,
        logprob_threshold: -1.0,
        condition_on_previous_text: false,
      }) as { text: string; chunks?: Array<{ text: string; timestamp: [number, number | null] }> };
      
      const duration = performance.now() - startTime;
      const text = result?.text?.trim() || '';

      // Ignore common one-word hallucinations if they appear alone
      const hallucinations = ['Thank you.', 'Thanks for watching.', 'Subtitled by', 'I\'m gonna be in a bed with you.'];
      const isHallucination = hallucinations.some(h => text.includes(h)) && text.length < 30;

      if (text && !isHallucination) {
        console.log(`[Worker] Inference: "${text}" (${duration.toFixed(0)}ms, RMS: ${rms.toFixed(4)})`);
        
        self.postMessage({ 
          type: 'result', 
          text: text, 
          duration,
          chunks: result.chunks 
        });

        if (result.chunks && result.chunks.length > 0) {
          const bufferStartTimestamp = Math.max(0, (totalSamplesProcessed - audioBuffer.length) / SAMPLE_RATE);
          const currentEndTimestamp = totalSamplesProcessed / SAMPLE_RATE;
          
          let stableText = '';
          let newFinalizedTimestamp = lastFinalizedTimestamp;

          for (const chunk of result.chunks) {
            const [, end] = chunk.timestamp;
            if (end === null || end === undefined) continue;
            const absoluteEnd = bufferStartTimestamp + end;

            if (absoluteEnd > lastFinalizedTimestamp && absoluteEnd < currentEndTimestamp - STABLE_THRESHOLD_S) {
              stableText += chunk.text;
              newFinalizedTimestamp = absoluteEnd;
            }
          }

          if (stableText.trim()) {
            self.postMessage({ type: 'final_result', text: stableText.trim() });
            lastFinalizedTimestamp = newFinalizedTimestamp;
          }
        }
      }
    } catch (error) {
      console.error('Transcription error', error);
      self.postMessage({ type: 'error', message: 'Transcription failed.' });
    } finally {
      isProcessing = false;
    }
  }
};

function updateBuffer(audio: Float32Array) {
  const newBuffer = new Float32Array(audioBuffer.length + audio.length);
  newBuffer.set(audioBuffer);
  newBuffer.set(audio, audioBuffer.length);
  totalSamplesProcessed += audio.length;
  if (newBuffer.length > MAX_BUFFER_SIZE) {
    audioBuffer = newBuffer.slice(newBuffer.length - MAX_BUFFER_SIZE);
  } else {
    audioBuffer = newBuffer;
  }
}
