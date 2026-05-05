import { Device, types as mediasoupTypes } from 'mediasoup-client';
import axios from 'axios';
import { AuthService } from '../auth.service';
import { 
  type TranscriptionEvent, 
  type TranscriptionTier, 
  type DiarizationMode 
} from '@caroline/shared';

export { type TranscriptionEvent, type TranscriptionTier, type DiarizationMode };

export class TranscriptionService {
  private device: Device | null = null;
  private transport: mediasoupTypes.Transport | null = null;
  private producer: mediasoupTypes.Producer | null = null;
  private eventSource: EventSource | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private volumeInterval: ReturnType<typeof setInterval> | null = null;
  private lobbyId: string;
  private userId: string = 'unknown';
  private mode: DiarizationMode = 'per-mic';
  
  private onTranscriptCallbacks: Set<(ev: TranscriptionEvent) => void> = new Set();
  private onStatusCallbacks: Set<(status: string, message: string, progress?: number) => void> = new Set();
  private onVolumeCallbacks: Set<(volume: number) => void> = new Set();

  private vadActive: boolean = false;
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly SILENCE_THRESHOLD = 0.015; // RMS volume threshold
  private readonly SILENCE_DELAY = 1200; // Delay in ms before pausing producer

  constructor(lobbyId: string) {
    this.lobbyId = lobbyId;
  }

  setUserId(userId: string) {
    this.userId = userId;
  }

  setMode(mode: DiarizationMode) {
    this.mode = mode;
  }

  setLanguage(lang: string) {
    // Backend provider handles language detection or configuration
    console.log('Language set to:', lang);
  }

  onTranscript(callback: (ev: TranscriptionEvent) => void) {
    this.onTranscriptCallbacks.add(callback);
    return () => this.onTranscriptCallbacks.delete(callback);
  }

  onStatus(callback: (status: string, message: string, progress?: number) => void) {
    this.onStatusCallbacks.add(callback);
    return () => this.onStatusCallbacks.delete(callback);
  }

  onVolume(callback: (volume: number) => void) {
    this.onVolumeCallbacks.add(callback);
    return () => this.onVolumeCallbacks.delete(callback);
  }

  async start(deviceId?: string) {
    try {
      console.log('[TranscriptionService] Starting...', { lobbyId: this.lobbyId, userId: this.userId, deviceId });
      this.onStatusCallbacks.forEach(cb => cb('initializing', 'Connecting to transcription service...'));
      
      const token = AuthService.getToken();
      const headers = { Authorization: `Bearer ${token}` };

      // 1. Get Router Capabilities
      console.log('[TranscriptionService] Fetching router capabilities...');
      const { data: routerRtpCapabilities } = await axios.get(`/api/v1/webrtc/${this.lobbyId}/capabilities`, { headers });
      console.log('[TranscriptionService] Router capabilities received');

      // 2. Initialize Mediasoup Device
      this.device = new Device();
      await this.device.load({ routerRtpCapabilities });
      console.log('[TranscriptionService] Mediasoup device loaded');

      // 3. Create Server-side Transport
      const { data: transportInfo } = await axios.post(`/api/v1/webrtc/${this.lobbyId}/transport`, {}, { headers });
      console.log('[TranscriptionService] Server transport created', { transportId: transportInfo.id });

      // 4. Create Client-side Send Transport
      this.transport = this.device.createSendTransport(transportInfo);

      this.transport.on('connect', async ({ dtlsParameters }: { dtlsParameters: mediasoupTypes.DtlsParameters }, callback: () => void, errback: (error: Error) => void) => {
        try {
          console.log('[TranscriptionService] Connecting transport...');
          await axios.post(`/api/v1/webrtc/transport/${this.transport!.id}/connect`, { dtlsParameters }, { headers });
          console.log('[TranscriptionService] Transport connected');
          callback();
        } catch (error: any) {
          console.error('[TranscriptionService] Transport connection failed', error);
          errback(error);
        }
      });

      this.transport.on('produce', async ({ kind, rtpParameters, appData }: { kind: mediasoupTypes.MediaKind, rtpParameters: mediasoupTypes.RtpParameters, appData: Record<string, unknown> }, callback: (data: { id: string }) => void, errback: (error: Error) => void) => {
        try {
          console.log('[TranscriptionService] Starting production...', { kind });
          const { data } = await axios.post(`/api/v1/webrtc/transport/${this.transport!.id}/produce`, {
            kind,
            rtpParameters,
            appData: { ...appData, lobbyId: this.lobbyId, userId: this.userId },
            lobbyId: this.lobbyId
          }, { headers });
          console.log('[TranscriptionService] Production started', { producerId: data.id });
          callback({ id: data.id });
        } catch (error: any) {
          console.error('[TranscriptionService] Production failed', error);
          errback(error);
        }
      });

      // 5. Capture Audio and Produce
      const baseAudioConstraints = { 
        sampleRate: 16000, 
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true
      };
      
      const constraints = (deviceId && deviceId !== '') 
        ? { audio: { ...baseAudioConstraints, deviceId: { exact: deviceId } } } 
        : { audio: baseAudioConstraints };
        
      console.log('[TranscriptionService] Requesting mic access...', constraints);
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      const track = stream.getAudioTracks()[0];
      console.log('[TranscriptionService] Mic access granted', { trackLabel: track.label });
      
      // We clone the track for the producer so that pausing the producer 
      // (which disables the track) doesn't kill our local volume monitoring.
      const producerTrack = track.clone();
      this.producer = await this.transport.produce({ track: producerTrack });

      // Start with producer paused (VAD will resume it)
      await this.producer.pause();
      this.vadActive = false;

      // Start volume monitoring using the ORIGINAL track
      await this.setupVolumeMonitoring(stream);

      // 6. Connect SSE for real-time transcripts
      this.startSSE(token);

      this.onStatusCallbacks.forEach(cb => cb('ready', 'Connected'));
      console.log('[TranscriptionService] Start sequence complete');
    } catch (error: any) {
      console.error('[TranscriptionService] Failed to start transcription', error);
      this.onStatusCallbacks.forEach(cb => cb('error', error.message || 'Connection failed'));
    }
  }

  private monitorVAD(volume: number) {
    if (volume > this.SILENCE_THRESHOLD) {
      if (!this.vadActive) {
        this.vadActive = true;
        this.producer?.resume();
        console.log('[TranscriptionService] VAD: Speech detected, resuming producer');
      }
      if (this.silenceTimer) {
        clearTimeout(this.silenceTimer);
        this.silenceTimer = null;
      }
    } else {
      if (this.vadActive && !this.silenceTimer) {
        this.silenceTimer = setTimeout(() => {
          this.vadActive = false;
          this.producer?.pause();
          console.log('[TranscriptionService] VAD: Silence detected, pausing producer');
          this.silenceTimer = null;
        }, this.SILENCE_DELAY);
      }
    }
  }

  private async setupVolumeMonitoring(stream: MediaStream) {
    try {
      const track = stream.getAudioTracks()[0];
      console.log('[TranscriptionService] Monitoring Track Diagnostics:', {
        label: track.label,
        enabled: track.enabled,
        muted: track.muted,
        readyState: track.readyState
      });

      console.log('[TranscriptionService] Setting up volume monitoring...');
      this.audioContext = new AudioContext();
      
      // Use a dedicated stream for monitoring to avoid any side-effects from Mediasoup
      const monitorStream = new MediaStream([track]);
      const source = this.audioContext.createMediaStreamSource(monitorStream);
      
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      
      const silence = this.audioContext.createGain();
      silence.gain.value = 0;
      
      source.connect(this.analyser);
      this.analyser.connect(silence);
      silence.connect(this.audioContext.destination);

      if (this.audioContext.state === 'suspended') {
        console.log('[TranscriptionService] AudioContext suspended, resuming...');
        await this.audioContext.resume();
      }

      const bufferLength = this.analyser.fftSize;
      const dataArray = new Uint8Array(bufferLength);

      console.log('[TranscriptionService] Volume polling started', { 
        state: this.audioContext.state,
        sampleRate: this.audioContext.sampleRate,
        bufferLength
      });

      let iteration = 0;
      this.volumeInterval = setInterval(() => {
        iteration++;
        if (this.analyser) {
          this.analyser.getByteTimeDomainData(dataArray);
          
          let sumOfSquares = 0;
          for (let i = 0; i < bufferLength; i++) {
            const amplitude = (dataArray[i] - 128) / 128;
            sumOfSquares += amplitude * amplitude;
          }
          const rms = Math.sqrt(sumOfSquares / bufferLength);
          const normalizedVolume = Math.min(1, rms * 10);
          
          if (iteration % 20 === 0) {
            console.log('[TranscriptionService] Volume Check:', {
              rms: rms.toFixed(4),
              normalized: normalizedVolume.toFixed(4),
              peakByte: Math.max(...dataArray),
              minByte: Math.min(...dataArray),
              trackEnabled: track.enabled,
              trackMuted: track.muted,
              trackState: track.readyState
            });
          }
          
          this.monitorVAD(normalizedVolume);
          this.onVolumeCallbacks.forEach(cb => cb(normalizedVolume));
        }
      }, 100);
    } catch (e) {
      console.error('[TranscriptionService] Failed to setup volume monitoring', e);
    }
  }


  private startSSE(token: string | null) {
    const url = `/api/v1/transcript/${this.lobbyId}/stream${token ? `?token=${token}` : ''}`;
    console.log('[TranscriptionService] Connecting to SSE...', { url });
    this.eventSource = new EventSource(url);

    this.eventSource.onopen = () => console.log('[TranscriptionService] SSE Connection opened');
    this.eventSource.onerror = (e) => console.error('[TranscriptionService] SSE Error', e);

    this.eventSource.addEventListener('utterance', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        console.log('[TranscriptionService] Transcript received', data);
        const transcriptEvent: TranscriptionEvent = {
          text: data.text,
          isFinal: data.isFinal ?? true,
          confidence: data.confidence || 1,
          participantId: data.participantId || 'unknown',
          speaker: data.speaker || data.participantId || 'unknown',
          timestamp: data.timestamp || new Date().toISOString(),
          tier: 'cloud-provider',
          mode: this.mode
        };
        this.onTranscriptCallbacks.forEach(cb => cb(transcriptEvent));
      } catch (e) {
        console.error('[TranscriptionService] Failed to parse SSE transcript', e);
      }
    });
  }

  stop() {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    
    if (this.producer) {
      this.producer.track?.stop();
      this.producer.close();
    }
    
    this.transport?.close();
    this.eventSource?.close();
    
    if (this.volumeInterval) clearInterval(this.volumeInterval);
    this.audioContext?.close().catch(() => {});
    this.audioContext = null;
    this.analyser = null;

    this.onStatusCallbacks.forEach(cb => cb('stopped', 'Disconnected'));
  }
}
