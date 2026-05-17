import { Device, types as mediasoupTypes } from 'mediasoup-client';
import axios from 'axios';
import { AuthService } from './auth.service';
import {
  type TranscriptionEvent,
  type TranscriptionTier,
  type DiarizationMode
} from '@caroline/shared';

export { type TranscriptionEvent, type TranscriptionTier, type DiarizationMode };

export interface MuteState {
  state: 'idle' | 'muted' | 'awaiting_consent';
  initiatorId: string;
  consentedUserIds: string[];
  pendingUserIds: string[];
}

export class MediaService {
  private device: Device | null = null;
  private transport: mediasoupTypes.Transport | null = null;
  private audioProducer: mediasoupTypes.Producer | null = null;
  private videoProducer: mediasoupTypes.Producer | null = null;
  private eventSource: EventSource | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private volumeInterval: ReturnType<typeof setInterval> | null = null;
  private lobbyId: string;
  private userId: string = 'unknown';
  private mode: DiarizationMode = 'per-mic';

  private audioStream: MediaStream | null = null;
  private videoStream: MediaStream | null = null;
  private audioTrack: MediaStreamTrack | null = null;
  private videoTrack: MediaStreamTrack | null = null;

  private perUserMuted: boolean = false;
  private globalMuted: boolean = false;
  private selectedVideoDeviceId: string = '';

  private onTranscriptCallbacks: Set<(ev: TranscriptionEvent) => void> = new Set();
  private onStatusCallbacks: Set<(status: string, message: string, progress?: number) => void> = new Set();
  private onVolumeCallbacks: Set<(volume: number) => void> = new Set();
  private onVideoStreamCallbacks: Set<(stream: MediaStream | null) => void> = new Set();
  private onMuteStateCallbacks: Set<(state: MuteState) => void> = new Set();

  private seenTranscripts: Set<string> = new Set();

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
    console.log('Language set to:', lang);
  }

  setSelectedVideoDeviceId(deviceId: string) {
    this.selectedVideoDeviceId = deviceId;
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

  onVideoStream(callback: (stream: MediaStream | null) => void) {
    this.onVideoStreamCallbacks.add(callback);
    return () => this.onVideoStreamCallbacks.delete(callback);
  }

  onMuteState(callback: (state: MuteState) => void) {
    this.onMuteStateCallbacks.add(callback);
    return () => this.onMuteStateCallbacks.delete(callback);
  }

  getAudioTrack(): MediaStreamTrack | null {
    return this.audioTrack;
  }

  getVideoTrack(): MediaStreamTrack | null {
    return this.videoTrack;
  }

  isPerUserMuted(): boolean {
    return this.perUserMuted;
  }

  setGlobalMuteState(state: MuteState) {
    const wasGloballyMuted = this.globalMuted;
    this.globalMuted = state.state !== 'idle';

    if (this.globalMuted && !wasGloballyMuted) {
      this.forceMuteAllTracks(true);
    } else if (!this.globalMuted && wasGloballyMuted) {
      this.forceMuteAllTracks(false);
      this.restorePerUserMute();
    }
  }

  private forceMuteAllTracks(mute: boolean) {
    if (this.audioTrack) {
      this.audioTrack.enabled = mute ? false : !this.perUserMuted;
    }
    if (this.videoTrack) {
      this.videoTrack.enabled = !mute;
    }
  }

  private restorePerUserMute() {
    if (this.audioTrack) {
      this.audioTrack.enabled = !this.perUserMuted;
    }
    if (this.videoTrack) {
      this.videoTrack.enabled = true;
    }
  }

  toggleMute(): boolean {
    if (this.globalMuted) return this.perUserMuted;

    this.perUserMuted = !this.perUserMuted;

    if (this.audioTrack) {
      this.audioTrack.enabled = !this.perUserMuted;
    }

    return this.perUserMuted;
  }

  setMuted(muted: boolean) {
    this.perUserMuted = muted;

    if (this.audioTrack && !this.globalMuted) {
      this.audioTrack.enabled = !muted;
    }
  }

  async start(audioDeviceId?: string) {
    try {
      console.log('[MediaService] Starting...', { lobbyId: this.lobbyId, userId: this.userId, audioDeviceId });
      this.onStatusCallbacks.forEach(cb => cb('initializing', 'Connecting to media service...'));

      const token = AuthService.getToken();
      const headers = { Authorization: `Bearer ${token}` };

      const { data: routerRtpCapabilities } = await axios.get<{ routerRtpCapabilities: mediasoupTypes.RtpCapabilities }>(
        `/api/v1/webrtc/${this.lobbyId}/capabilities`, { headers }
      );

      this.device = new Device();
      await this.device.load({ routerRtpCapabilities: routerRtpCapabilities.routerRtpCapabilities });

      const { data: transportInfo } = await axios.post<mediasoupTypes.TransportOptions>(
        `/api/v1/webrtc/${this.lobbyId}/transport`, {}, { headers }
      );

      this.transport = this.device.createSendTransport(transportInfo);

      this.transport.on('connect', ({ dtlsParameters }: { dtlsParameters: mediasoupTypes.DtlsParameters }, callback: () => void, errback: (error: Error) => void) => {
        const t = this.transport;
        if (!t) return errback(new Error('Transport is missing'));

        axios.post(`/api/v1/webrtc/transport/${t.id}/connect`, { dtlsParameters }, { headers })
          .then(() => callback())
          .catch(err => errback(err instanceof Error ? err : new Error(String(err))));
      });

      this.transport.on('produce', ({ kind, rtpParameters, appData }: {
        kind: mediasoupTypes.MediaKind;
        rtpParameters: mediasoupTypes.RtpParameters;
        appData: Record<string, unknown>;
      }, callback: (data: { id: string }) => void, errback: (error: Error) => void) => {
        const t = this.transport;
        if (!t) return errback(new Error('Transport is missing'));

        axios.post<{ id: string }>(`/api/v1/webrtc/transport/${t.id}/produce`, {
          kind,
          rtpParameters,
          appData: { ...appData, lobbyId: this.lobbyId, userId: this.userId },
          lobbyId: this.lobbyId
        }, { headers })
          .then(({ data }) => callback({ id: data.id }))
          .catch(err => errback(err instanceof Error ? err : new Error(String(err))));
      });

      // Capture audio
      await this.captureAudio(audioDeviceId);

      // Capture video
      await this.captureVideo();

      this.startSSE(token);

      this.onStatusCallbacks.forEach(cb => cb('ready', 'Connected'));
    } catch (err) {
      const error = err as Error;
      console.error('[MediaService] Failed to start', error);
      this.onStatusCallbacks.forEach(cb => cb('error', error.message || 'Connection failed'));
    }
  }

  private async captureAudio(deviceId?: string) {
    const baseAudioConstraints: MediaTrackConstraints = {
      sampleRate: 16000,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true
    };

    const constraints: MediaStreamConstraints = (deviceId && deviceId !== '')
      ? { audio: { ...baseAudioConstraints, deviceId: { exact: deviceId } } }
      : { audio: baseAudioConstraints };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.audioStream = stream;
    const track = stream.getAudioTracks()[0];
    if (!track) throw new Error('No audio track found in stream');
    this.audioTrack = track;

    const producerTrack = track.clone();
    if (this.transport) {
      this.audioProducer = await this.transport.produce({ track: producerTrack });
    }

    await this.setupVolumeMonitoring(stream);
  }

  private async captureVideo() {
    try {
      const videoConstraints: MediaTrackConstraints = {
        width: { ideal: 480 },
        height: { ideal: 270 },
        frameRate: { ideal: 30 }
      };

      if (this.selectedVideoDeviceId) {
        videoConstraints.deviceId = { exact: this.selectedVideoDeviceId };
      }

      const constraints: MediaStreamConstraints = { video: videoConstraints };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.videoStream = stream;
      const track = stream.getVideoTracks()[0];
      if (!track) {
        console.warn('[MediaService] No video track found');
        return;
      }
      this.videoTrack = track;

      if (this.transport) {
        this.videoProducer = await this.transport.produce({
          track,
          codecOptions: { videoGoogleStartBitrate: 300 }
        });
      }

      this.onVideoStreamCallbacks.forEach(cb => cb(stream));
    } catch (err) {
      console.warn('[MediaService] Video capture failed (non-fatal)', err);
    }
  }

  private async setupVolumeMonitoring(stream: MediaStream) {
    try {
      const track = stream.getAudioTracks()[0];
      if (!track) return;

      this.audioContext = new AudioContext();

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
        await this.audioContext.resume();
      }

      const bufferLength = this.analyser.fftSize;
      const dataArray = new Uint8Array(bufferLength);

      this.volumeInterval = setInterval(() => {
        const a = this.analyser;
        if (a) {
          a.getByteTimeDomainData(dataArray);

          let sumOfSquares = 0;
          for (let i = 0; i < bufferLength; i++) {
            const amplitude = ((dataArray[i] ?? 128) - 128) / 128;
            sumOfSquares += amplitude * amplitude;
          }
          const rms = Math.sqrt(sumOfSquares / bufferLength);
          const normalizedVolume = Math.min(1, rms * 10);

          this.onVolumeCallbacks.forEach(cb => cb(normalizedVolume));
        }
      }, 100);
    } catch (e) {
      console.error('[MediaService] Failed to setup volume monitoring', e);
    }
  }

  private async fetchTranscriptionHistory(headers: Record<string, string>) {
    try {
      const { data } = await axios.get<{ data: Array<{ userId: string; content: string; timestamp: string; type: string }> }>(
        `/api/v1/lobby/${this.lobbyId}/buffer?windowMs=60000&type=transcript`,
        { headers }
      );

      for (const item of data.data) {
        if (item.type !== 'transcript') continue;

        const dedupKey = `${item.content}|${item.timestamp}`;
        if (this.seenTranscripts.has(dedupKey)) continue;
        this.seenTranscripts.add(dedupKey);

        const transcriptEvent: TranscriptionEvent = {
          text: item.content,
          isFinal: true,
          confidence: 1,
          participantId: item.userId,
          speaker: item.userId,
          timestamp: item.timestamp,
          tier: 'cloud-provider',
          mode: this.mode
        };
        this.onTranscriptCallbacks.forEach(cb => cb(transcriptEvent));
      }
    } catch (e) {
      console.error('[MediaService] Failed to fetch history', e);
    }
  }

  private startSSE(token: string | null) {
    const url = `/api/v1/transcript/${this.lobbyId}/stream${token ? `?token=${token}` : ''}`;
    const headers = { Authorization: `Bearer ${token}` };

    this.eventSource = new EventSource(url);

    this.eventSource.onopen = () => {
      void this.fetchTranscriptionHistory(headers);
    };
    this.eventSource.onerror = (e) => console.error('[MediaService] SSE Error', e);

    this.eventSource.addEventListener('history', (event: MessageEvent) => {
      try {
        const history = JSON.parse(event.data) as Array<{ userId: string; content: string; timestamp: string; type?: string }>;

        for (const data of history) {
          if ('type' in data && data.type !== 'transcript') continue;

          const dedupKey = `${data.content}|${data.timestamp}`;
          if (this.seenTranscripts.has(dedupKey)) continue;
          this.seenTranscripts.add(dedupKey);

          const transcriptEvent: TranscriptionEvent = {
            text: data.content,
            isFinal: true,
            confidence: 1,
            participantId: data.userId,
            speaker: data.userId,
            timestamp: data.timestamp,
            tier: 'cloud-provider',
            mode: this.mode
          };
          this.onTranscriptCallbacks.forEach(cb => cb(transcriptEvent));
        }
      } catch (e) {
        console.error('[MediaService] Failed to parse SSE history', e);
      }
    });

    this.eventSource.addEventListener('utterance', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as {
          text: string;
          isFinal?: boolean;
          confidence?: number;
          participantId?: string;
          speaker?: string;
          timestamp?: string;
        };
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
        console.error('[MediaService] Failed to parse SSE transcript', e);
      }
    });
  }

  stop() {
    this.audioProducer?.track?.stop();
    this.audioProducer?.close();
    this.videoProducer?.track?.stop();
    this.videoProducer?.close();

    this.transport?.close();
    this.eventSource?.close();

    this.audioStream?.getTracks().forEach(t => t.stop());
    this.videoStream?.getTracks().forEach(t => t.stop());

    if (this.volumeInterval) clearInterval(this.volumeInterval);
    void this.audioContext?.close().catch(() => {});
    this.audioContext = null;
    this.analyser = null;
    this.seenTranscripts = new Set();

    this.onVideoStreamCallbacks.forEach(cb => cb(null));

    this.onStatusCallbacks.forEach(cb => cb('stopped', 'Disconnected'));
  }
}
