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

export interface RemoteParticipantState {
  userId: string;
  displayName?: string;
  hasAudio: boolean;
  hasVideo: boolean;
}

export class MediaService {
  private device: Device | null = null;
  private transport: mediasoupTypes.Transport | null = null;
  private recvTransport: mediasoupTypes.Transport | null = null;
  private audioProducer: mediasoupTypes.Producer | null = null;
  private videoProducer: mediasoupTypes.Producer | null = null;
  private remoteConsumers: Map<string, mediasoupTypes.Consumer> = new Map(); // producerId -> Consumer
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
  private replacementTrack: MediaStreamTrack | null = null;
  private videoTrack: MediaStreamTrack | null = null;

  private perUserMuted: boolean = false;
  private globalMuted: boolean = false;
  private selectedVideoDeviceId: string = '';

  private knownProducerIds: Set<string> = new Set();
  private remoteParticipantMap: Map<string, RemoteParticipantState> = new Map();

  private onTranscriptCallbacks: Set<(ev: TranscriptionEvent) => void> = new Set();
  private onStatusCallbacks: Set<(status: string, message: string, progress?: number) => void> = new Set();
  private onVolumeCallbacks: Set<(volume: number) => void> = new Set();
  private onVideoStreamCallbacks: Set<(stream: MediaStream | null) => void> = new Set();
  private onMuteStateCallbacks: Set<(state: MuteState) => void> = new Set();
  private onRemoteVideoTrackCallbacks: Set<(track: MediaStreamTrack, userId: string) => void> = new Set();
  private onRemoteAudioTrackCallbacks: Set<(track: MediaStreamTrack, userId: string) => void> = new Set();
  private onRemoteParticipantsCallbacks: Set<(participants: RemoteParticipantState[]) => void> = new Set();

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

  onRemoteVideoTrack(callback: (track: MediaStreamTrack, userId: string) => void) {
    this.onRemoteVideoTrackCallbacks.add(callback);
    return () => this.onRemoteVideoTrackCallbacks.delete(callback);
  }

  onRemoteAudioTrack(callback: (track: MediaStreamTrack, userId: string) => void) {
    this.onRemoteAudioTrackCallbacks.add(callback);
    return () => this.onRemoteAudioTrackCallbacks.delete(callback);
  }

  onRemoteParticipants(callback: (participants: RemoteParticipantState[]) => void) {
    this.onRemoteParticipantsCallbacks.add(callback);
    return () => this.onRemoteParticipantsCallbacks.delete(callback);
  }

  getAudioTrack(): MediaStreamTrack | null {
    return this.audioTrack;
  }

  /**
   * Replace the WebRTC audio producer's source track.
   * Pass a MediaStreamTrack to swap the mic input with a synthetic audio source
   * (used by capture_audio tool). Pass null to restore the original mic track.
   */
  replaceAudioTrack(track: MediaStreamTrack | null): boolean {
    if (!this.audioProducer) {
      console.warn('[MediaService] replaceAudioTrack: no audio producer');
      return false;
    }
    if (!this.audioTrack) {
      console.warn('[MediaService] replaceAudioTrack: no original audio track to restore');
      return false;
    }
    if (track) {
      const producerTrack = track.clone();
      this.audioProducer.replaceTrack({ track: producerTrack });
      this.replacementTrack?.stop();
      this.replacementTrack = producerTrack;
      console.log('[MediaService] Replaced audio track with synthetic source');
      return true;
    } else {
      const originalClone = this.audioTrack.clone();
      this.audioProducer.replaceTrack({ track: originalClone });
      this.replacementTrack?.stop();
      this.replacementTrack = null;
      console.log('[MediaService] Restored original microphone track');
      return true;
    }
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
    if (this.audioProducer) {
      if (mute) {
        this.audioProducer.pause();
      } else if (!this.perUserMuted) {
        this.audioProducer.resume();
      }
    }
  }

  private restorePerUserMute() {
    if (this.audioTrack) {
      this.audioTrack.enabled = !this.perUserMuted;
    }
    if (this.videoTrack) {
      this.videoTrack.enabled = true;
    }
    if (this.audioProducer && !this.perUserMuted) {
      this.audioProducer.resume();
    }
  }

  toggleMute(): boolean {
    if (this.globalMuted) return this.perUserMuted;

    this.perUserMuted = !this.perUserMuted;

    if (this.audioTrack) {
      this.audioTrack.enabled = !this.perUserMuted;
    }

    if (this.audioProducer) {
      if (this.perUserMuted) {
        this.audioProducer.pause();
      } else {
        this.audioProducer.resume();
      }
    }

    return this.perUserMuted;
  }

  setMuted(muted: boolean) {
    this.perUserMuted = muted;

    if (this.audioTrack && !this.globalMuted) {
      this.audioTrack.enabled = !muted;
    }

    if (this.audioProducer && !this.globalMuted) {
      if (muted) {
        this.audioProducer.pause();
      } else {
        this.audioProducer.resume();
      }
    }
  }

  private notifyRemoteParticipantsChange() {
    const participants = Array.from(this.remoteParticipantMap.values());
    this.onRemoteParticipantsCallbacks.forEach(cb => cb(participants));
  }

  private async consumeExistingProducers(headers: Record<string, string>) {
    try {
      const { data: producers } = await axios.get<Array<{ producerId: string; kind: string; userId: string }>>(
        `/api/v1/webrtc/${this.lobbyId}/producers`, { headers }
      );

      if (!Array.isArray(producers)) return;

      for (const p of producers) {
        if (p.userId === this.userId) continue;
        await this.consumeRemoteProducer(p.producerId, p.kind, p.userId, headers);
      }
    } catch (err) {
      console.warn('[MediaService] Failed to fetch existing producers', err);
    }
  }

  async consumeRemoteProducer(producerId: string, kind: string, userId: string, headers?: Record<string, string>) {
    if (!this.recvTransport) return;
    if (this.knownProducerIds.has(producerId)) return;

    const token = AuthService.getToken();
    const authHeaders = headers || { Authorization: `Bearer ${token}` };

    try {
      const { data: consumerInfo } = await axios.post<{
        id: string;
        producerId: string;
        kind: string;
        rtpParameters: mediasoupTypes.RtpParameters;
      }>(`/api/v1/webrtc/transport/${this.recvTransport.id}/consume`, {
        producerId,
        rtpCapabilities: this.device?.rtpCapabilities,
      }, { headers: authHeaders });

      const consumer = await this.recvTransport.consume({
        id: consumerInfo.id,
        producerId: consumerInfo.producerId,
        kind: consumerInfo.kind as mediasoupTypes.MediaKind,
        rtpParameters: consumerInfo.rtpParameters,
      });

      this.knownProducerIds.add(producerId);
      this.remoteConsumers.set(producerId, consumer);

      // Update participant state
      const existing = this.remoteParticipantMap.get(userId) || { userId, hasAudio: false, hasVideo: false };
      if (kind === 'video') {
        existing.hasVideo = true;
      } else if (kind === 'audio') {
        existing.hasAudio = true;
      }
      this.remoteParticipantMap.set(userId, existing);
      this.notifyRemoteParticipantsChange();

      // Forward the track to callbacks
      const track = consumer.track;
      if (kind === 'video') {
        this.onRemoteVideoTrackCallbacks.forEach(cb => cb(track, userId));
      } else if (kind === 'audio') {
        this.onRemoteAudioTrackCallbacks.forEach(cb => cb(track, userId));
      }

      consumer.on('trackended', () => {
        this.knownProducerIds.delete(producerId);
        this.remoteConsumers.delete(producerId);
      });

      consumer.on('transportclose', () => {
        this.knownProducerIds.delete(producerId);
        this.remoteConsumers.delete(producerId);
      });
    } catch (err) {
      console.warn(`[MediaService] Failed to consume remote producer ${producerId}`, err);
    }
  }

  private removeRemoteProducer(producerId: string) {
    const consumer = this.remoteConsumers.get(producerId);
    if (consumer) {
      consumer.close();
      this.remoteConsumers.delete(producerId);
    }
    this.knownProducerIds.delete(producerId);
  }

  private removeRemoteParticipant(userId: string) {
    for (const [producerId, consumer] of this.remoteConsumers) {
      if (consumer.appData?.['userId'] === userId) {
        consumer.close();
        this.remoteConsumers.delete(producerId);
        this.knownProducerIds.delete(producerId);
      }
    }
    this.remoteParticipantMap.delete(userId);
    this.notifyRemoteParticipantsChange();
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

      this.transport.on('connectionstatechange', (state: string) => {
        console.log('[MediaService] Send transport ICE state:', state);
      });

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

      // Create RecvTransport for consuming remote producers
      const { data: recvTransportInfo } = await axios.post<mediasoupTypes.TransportOptions>(
        `/api/v1/webrtc/${this.lobbyId}/recv-transport`, {}, { headers }
      );

      this.recvTransport = this.device.createRecvTransport(recvTransportInfo);

      this.recvTransport.on('connectionstatechange', (state: string) => {
        console.log('[MediaService] Recv transport ICE state:', state);
      });

      this.recvTransport.on('connect', ({ dtlsParameters }: { dtlsParameters: mediasoupTypes.DtlsParameters }, callback: () => void, errback: (error: Error) => void) => {
        const t = this.recvTransport;
        if (!t) return errback(new Error('RecvTransport is missing'));

        axios.post(`/api/v1/webrtc/transport/${t.id}/connect`, { dtlsParameters }, { headers })
          .then(() => callback())
          .catch(err => errback(err instanceof Error ? err : new Error(String(err))));
      });

      // Capture audio
      await this.captureAudio(audioDeviceId);

      // Capture video
      await this.captureVideo();

      // Consume existing producers in the lobby (late-joiner case)
      await this.consumeExistingProducers(headers);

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
      console.log('[MediaService] Audio producer created:', { id: this.audioProducer.id, paused: this.audioProducer.paused });

      // Monitor producer stats to verify RTP is flowing
      const statsInterval = setInterval(async () => {
        try {
          const stats = await this.audioProducer?.getStats();
          const score = (stats as unknown as Array<{ score?: number }>)?.[0]?.score;
          console.log('[MediaService] Audio producer stats:', { score, byteCount: (stats as unknown as Array<{ byteCount?: number }>)?.[0]?.byteCount });
        } catch { /* stats not available yet */ }
      }, 3000);
      setTimeout(() => clearInterval(statsInterval), 15000);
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

    // Peer producer: a remote participant started producing media
    this.eventSource.addEventListener('peer-producer', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { producerId: string; kind: string; userId: string };
        this.consumeRemoteProducer(data.producerId, data.kind, data.userId);
      } catch (e) {
        console.error('[MediaService] Failed to handle peer-producer SSE', e);
      }
    });

    // Peer producer closed: a remote participant stopped producing
    this.eventSource.addEventListener('peer-producer-closed', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { producerId: string; userId: string };
        this.removeRemoteProducer(data.producerId);
      } catch (e) {
        console.error('[MediaService] Failed to handle peer-producer-closed SSE', e);
      }
    });

    // Peer joined: a participant entered the lobby
    this.eventSource.addEventListener('peer-joined', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { userId: string; displayName?: string };
        if (!this.remoteParticipantMap.has(data.userId)) {
          this.remoteParticipantMap.set(data.userId, {
            userId: data.userId,
            displayName: data.displayName,
            hasAudio: false,
            hasVideo: false,
          });
          this.notifyRemoteParticipantsChange();
        }
      } catch (e) {
        console.error('[MediaService] Failed to handle peer-joined SSE', e);
      }
    });

    // Peer left: a participant disconnected
    this.eventSource.addEventListener('peer-left', (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { userId: string };
        this.removeRemoteParticipant(data.userId);
      } catch (e) {
        console.error('[MediaService] Failed to handle peer-left SSE', e);
      }
    });
  }

  stopVideo() {
    this.videoProducer?.close();
    this.videoProducer = null;
    this.videoTrack?.stop();
    this.videoTrack = null;
    this.videoStream?.getTracks().forEach(t => t.stop());
    this.videoStream = null;
    this.onVideoStreamCallbacks.forEach(cb => cb(null));
  }

  async startVideo() {
    await this.captureVideo();
  }

  get isVideoActive(): boolean {
    return this.videoStream !== null && this.videoTrack !== null;
  }

  stop() {
    this.audioProducer?.track?.stop();
    this.audioProducer?.close();
    this.videoProducer?.track?.stop();
    this.videoProducer?.close();

    for (const consumer of this.remoteConsumers.values()) {
      consumer.close();
    }
    this.remoteConsumers.clear();
    this.knownProducerIds.clear();
    this.remoteParticipantMap.clear();

    this.recvTransport?.close();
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
