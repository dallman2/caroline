import { IngressService } from '../ingress.service';

export type TranscriptionTier = 'tier-1-whisper' | 'tier-2-webspeech';
export type DiarizationMode = 'per-mic' | 'shared-mic';

export interface TranscriptionEvent {
  text: string;
  tier: TranscriptionTier;
  mode: DiarizationMode;
  speaker: string;
  isFinal: boolean;
}

export class TranscriptionService {
  private worker: Worker | null = null;
  private audioContext: AudioContext | null = null;
  private ingressService: IngressService;
  private recognition: any = null; // For Web Speech API
  private currentTier: TranscriptionTier = 'tier-1-whisper';
  private mode: DiarizationMode = 'per-mic';
  private userId: string = 'unknown';
  private onTranscriptCallbacks: Set<(ev: TranscriptionEvent) => void> = new Set();

  constructor(lobbyId: string) {
    this.ingressService = new IngressService(lobbyId);
  }

  setMode(mode: DiarizationMode) {
    this.mode = mode;
  }

  setUserId(userId: string) {
    this.userId = userId;
  }

  async start() {
    // Determine tier based on WebGPU support
    const hasWebGPU = 'gpu' in navigator;
    
    if (hasWebGPU) {
      await this.startWhisper();
    } else {
      console.warn('WebGPU not supported, falling back to Web Speech API');
      this.startWebSpeech();
    }
  }

  private async startWhisper() {
    this.currentTier = 'tier-1-whisper';
    
    // 1. Setup Worker
    this.worker = new Worker(
      new URL('./transcription.worker.ts', import.meta.url),
      { type: 'module' }
    );

    this.worker.onmessage = (event) => {
      const { type, text, status } = event.data;
      if (type === 'result' && text) {
        this.handleTranscript(text, true);
      } else if (type === 'status') {
        console.log('Transcription Worker Status:', status);
      }
    };

    this.worker.postMessage({ type: 'init' });

    // 2. Setup Audio Pipeline
    try {
      this.audioContext = new AudioContext({ sampleRate: 16000 });
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = this.audioContext.createMediaStreamSource(stream);

      // Register the AudioWorklet
      // Note: In Vite, we need the ?worker&url or similar for worklets sometimes,
      // but let's try the standard URL approach.
      await this.audioContext.audioWorklet.addModule(
        new URL('./audio.processor.ts', import.meta.url)
      );

      const workletNode = new AudioWorkletNode(this.audioContext, 'audio-processor');
      workletNode.port.onmessage = (event) => {
        const audioBuffer = event.data;
        this.worker?.postMessage({ type: 'process', audio: audioBuffer });
      };

      source.connect(workletNode);
    } catch (error) {
      console.error('Failed to setup Whisper audio pipeline', error);
      this.startWebSpeech(); // Fallback on failure
    }
  }

  private startWebSpeech() {
    this.currentTier = 'tier-2-webspeech';
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      console.error('Web Speech API not supported in this browser.');
      return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;

    this.recognition.onresult = (event: any) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }

      if (finalTranscript) {
        this.handleTranscript(finalTranscript, true);
      } else if (interimTranscript) {
        this.handleTranscript(interimTranscript, false);
      }
    };

    this.recognition.onerror = (event: any) => {
      console.error('Web Speech API Error', event.error);
    };

    this.recognition.start();
  }

  private handleTranscript(text: string, isFinal: boolean) {
    const event: TranscriptionEvent = {
      text: text.trim(),
      tier: this.currentTier,
      mode: this.mode,
      speaker: this.mode === 'per-mic' ? this.userId : 'room',
      isFinal
    };

    if (isFinal) {
      this.ingressService.sendTelemetry('transcript', {
        text: event.text,
        tier: event.tier,
        mode: event.mode,
        speaker: event.speaker,
        timestamp: new Date().toISOString()
      });
    }

    this.onTranscriptCallbacks.forEach(cb => cb(event));
  }

  onTranscript(callback: (ev: TranscriptionEvent) => void) {
    this.onTranscriptCallbacks.add(callback);
    return () => this.onTranscriptCallbacks.delete(callback);
  }

  stop() {
    this.worker?.terminate();
    this.worker = null;
    
    this.audioContext?.close();
    this.audioContext = null;

    this.recognition?.stop();
    this.recognition = null;
  }
}
