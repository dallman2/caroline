/**
 * AudioWorkletProcessor for efficient real-time audio capture.
 * Converts input to mono and buffers it for the main thread/worker.
 */

// Global declarations for AudioWorklet context
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

declare function registerProcessor(
  name: string,
  processorCtor: new (options?: Record<string, unknown>) => AudioWorkletProcessor
): void;

class AudioProcessor extends AudioWorkletProcessor {
  private bufferSize = 2048; // ~125ms of audio at 16kHz
  private buffer = new Float32Array(this.bufferSize);
  private writeIndex = 0;

  process(inputs: Float32Array[][]) {
    const input = inputs[0];
    if (!input) return true;
    const firstChannel = input[0];
    if (!firstChannel) return true;

    // Convert to mono by averaging channels if necessary
    const samples = firstChannel.length;

    for (let i = 0; i < samples; i++) {
      let sample = 0;
      for (let j = 0; j < input.length; j++) {
        const channel = input[j];
        if (channel) sample += channel[i] ?? 0;
      }
      this.buffer[this.writeIndex++] = sample / input.length;

      // If buffer is full, send it to the main thread
      if (this.writeIndex >= this.bufferSize) {
        this.port.postMessage(this.buffer);
        this.buffer = new Float32Array(this.bufferSize);
        this.writeIndex = 0;
      }
    }

    return true;
  }
}

registerProcessor('audio-processor', AudioProcessor);
export {}; // To make it a module for Vite
