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
  private language: string = 'en';
  private userId: string = 'unknown';
  private onTranscriptCallbacks: Set<(ev: TranscriptionEvent) => void> = new Set();
  private onStatusCallbacks: Set<(status: string, message: string, progress?: number) => void> = new Set();
  private onVolumeCallbacks: Set<(volume: number) => void> = new Set();

  constructor(lobbyId: string) {
    this.ingressService = new IngressService(lobbyId);
  }

  setLanguage(lang: string) {
    this.language = lang;
    this.worker?.postMessage({ type: 'config', language: lang });
  }

  onStatus(callback: (status: string, message: string, progress?: number) => void) {
    this.onStatusCallbacks.add(callback);
    return () => this.onStatusCallbacks.delete(callback);
  }

  onVolume(callback: (volume: number) => void) {
    this.onVolumeCallbacks.add(callback);
    return () => this.onVolumeCallbacks.delete(callback);
  }

  setMode(mode: DiarizationMode) {
    this.mode = mode;
  }

  setUserId(userId: string) {
    this.userId = userId;
  }

  async start(deviceId?: string) {
    // Determine tier based on WebGPU support
    const hasWebGPU = 'gpu' in navigator;
    
    if (hasWebGPU) {
      await this.startWhisper(deviceId);
    } else {
      console.warn('WebGPU not supported, falling back to Web Speech API');
      this.startWebSpeech();
    }
  }

  private async startWhisper(deviceId?: string) {
    this.currentTier = 'tier-1-whisper';
    
    // 1. Setup Worker
    this.worker = new Worker(
      new URL('./transcription.worker.ts', import.meta.url),
      { type: 'module' }
    );

    this.worker.onmessage = (event) => {
      const { type, text, status, message, progress } = event.data;
      if (type === 'result') {
        // Rolling buffer results are always interim until explicitly finalized
        this.handleTranscript(text || '', false);
      } else if (type === 'final_result') {
        this.handleTranscript(text || '', true);
      } else if (type === 'status') {
        console.log(`Transcription Worker Status [${status}]:`, message || status);
        this.onStatusCallbacks.forEach(cb => cb(status, message || status, progress));
      }
    };

    this.worker.postMessage({ type: 'init' });
    this.worker.postMessage({ type: 'config', language: this.language });

    // 2. Setup Audio Pipeline
    try {
      this.audioContext = new AudioContext({ sampleRate: 16000 });
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }
      
      const constraints = deviceId ? { audio: { deviceId: { exact: deviceId } } } : { audio: true };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      const track = stream.getAudioTracks()[0];
      console.log('Using audio device:', track.label, { state: track.readyState, enabled: track.enabled });
      
      const source = this.audioContext.createMediaStreamSource(stream);

      // Register the AudioWorklet
      const workletUrl = new URL('./audio.processor.ts', import.meta.url).href;
      await this.audioContext.audioWorklet.addModule(workletUrl);

      const workletNode = new AudioWorkletNode(this.audioContext, 'audio-processor');
      let dataCount = 0;
      workletNode.port.onmessage = (event) => {
        const audioBuffer = event.data;
        
        // Calculate RMS volume and check for signal
        let sum = 0;
        let maxAmp = 0;
        for (let i = 0; i < audioBuffer.length; i++) {
          const abs = Math.abs(audioBuffer[i]);
          if (abs > maxAmp) maxAmp = abs;
          sum += audioBuffer[i] * audioBuffer[i];
        }
        
        const rms = Math.sqrt(sum / audioBuffer.length);
        const normalizedVolume = Math.min(1, rms * 15); // Increased gain for debugging
        
        if (dataCount++ % 20 === 0) {
          console.log('Pipeline Stats:', { 
            rms: rms.toFixed(4), 
            maxAmp: maxAmp.toFixed(4), 
            volume: normalizedVolume.toFixed(2),
            hasSignal: maxAmp > 0.0001 
          });
        }
        
        this.onVolumeCallbacks.forEach(cb => cb(normalizedVolume));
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
    // Send one last transcript marked as final before stopping
    // This allows the last interim to be committed to the backend
    this.worker?.postMessage({ type: 'finalize' });

    this.worker?.terminate();
    this.worker = null;
    
    this.audioContext?.close();
    this.audioContext = null;

    this.recognition?.stop();
    this.recognition = null;
  }
}
