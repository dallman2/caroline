import { Device, types as mediasoupTypes } from 'mediasoup-client';
import axios from 'axios';
import { AuthService } from './auth.service';
import {
  type TranscriptionEvent,
  type TranscriptionTier,
  type DiarizationMode,
  type ParticipantView,
  logger,
} from '@caroline/shared';

interface SseEventSource {
  onEvent(eventName: string, handler: (data: unknown) => void): () => void;
}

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
  videoStream: MediaStream | null;
}

export class MediaService {
  private device: Device | null = null;
  private transport: mediasoupTypes.Transport | null = null;
  private recvTransport: mediasoupTypes.Transport | null = null;
  private audioProducer: mediasoupTypes.Producer | null = null;
  private videoProducer: mediasoupTypes.Producer | null = null;
  private _startPromise: Promise<void> | null = null;
  private remoteConsumers: Map<string, mediasoupTypes.Consumer> = new Map(); // producerId -> Consumer
  private eventUnsubscribers: Array<() => void> = [];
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
  private pendingRemoteProducers: Array<{ producerId: string; kind: string; userId: string }> = [];

  private onTranscriptCallbacks: Set<(ev: TranscriptionEvent) => void> = new Set();
  private onStatusCallbacks: Set<(status: string, message: string, progress?: number) => void> = new Set();
  private onVolumeCallbacks: Set<(volume: number) => void> = new Set();
  private onVideoStreamCallbacks: Set<(stream: MediaStream | null) => void> = new Set();
  private onMuteStateCallbacks: Set<(state: MuteState) => void> = new Set();
  private onRemoteVideoTrackCallbacks: Set<(track: MediaStreamTrack, userId: string) => void> = new Set();
  private onRemoteAudioTrackCallbacks: Set<(track: MediaStreamTrack, userId: string) => void> = new Set();
  private onRemoteParticipantsCallbacks: Set<(participants: RemoteParticipantState[]) => void> = new Set();
  private onParticipantsChangedCallbacks: Set<(participants: ParticipantView[]) => void> = new Set();

  private seenTranscripts: Set<string> = new Set();

  constructor(lobbyId: string, syncService: SseEventSource) {
    this.lobbyId = lobbyId;
    this.subscribeSseEvents(syncService);
  }

  private subscribeSseEvents(syncService: SseEventSource) {
    this.eventUnsubscribers.push(
      syncService.onEvent('history', (data) => {
        const history = data as Array<{ userId: string; speaker?: string; content: string; timestamp: string; type?: string; utteranceId?: string }>;
        for (const item of history) {
          if ('type' in item && item.type !== 'transcript') continue;
          const dedupKey = item.utteranceId || `${item.content}|${item.timestamp}|${item.userId || ''}`;
          if (this.seenTranscripts.has(dedupKey)) continue;
          this.seenTranscripts.add(dedupKey);
          const transcriptEvent: TranscriptionEvent = {
            text: item.content,
            isFinal: true,
            confidence: 1,
            participantId: item.userId,
            speaker: item.speaker || item.userId,
            timestamp: item.timestamp,
            tier: 'cloud-provider',
            mode: this.mode,
            utteranceId: item.utteranceId,
          };
          this.onTranscriptCallbacks.forEach(cb => cb(transcriptEvent));
        }
      }),
    );

    this.eventUnsubscribers.push(
      syncService.onEvent('utterance', (data) => {
        const d = data as {
          text: string; isFinal?: boolean; confidence?: number;
          participantId?: string; speaker?: string; timestamp?: string;
          utteranceId?: string;
        };
        const isFinal = typeof d.isFinal === 'boolean' ? d.isFinal : true;
        const dedupKey = d.utteranceId || `${d.text}|${d.timestamp}|${d.participantId || ''}`;
        if (this.seenTranscripts.has(dedupKey)) return;
        this.seenTranscripts.add(dedupKey);
        const transcriptEvent: TranscriptionEvent = {
          text: d.text,
          isFinal,
          confidence: d.confidence || 1,
          participantId: d.participantId || 'unknown',
          speaker: d.speaker || d.participantId || 'unknown',
          timestamp: d.timestamp || new Date().toISOString(),
          tier: 'cloud-provider',
          mode: this.mode,
          utteranceId: d.utteranceId,
        };
        this.onTranscriptCallbacks.forEach(cb => cb(transcriptEvent));
      }),
    );

    this.eventUnsubscribers.push(
      syncService.onEvent('peer-producer', (data) => {
        const d = data as { producerId: string; kind: string; userId: string };
        logger.info(`[MediaService] peer-producer: kind=${d.kind} userId=${d.userId} producerId=${d.producerId}`);
        // defense-in-depth: backend excludes originator via excludeUserId, but a
        // missing or undefined userId on the producer lets self-producer events
        // leak through — guard here alongside peer-joined/peer-left/presence-snapshot siblings
        if (d.userId === this.userId) return;
        this.consumeRemoteProducer(d.producerId, d.kind, d.userId);
      }),
    );

    this.eventUnsubscribers.push(
      syncService.onEvent('peer-producer-closed', (data) => {
        const d = data as { producerId: string; userId: string };
        this.removeRemoteProducer(d.producerId);
      }),
    );

    this.eventUnsubscribers.push(
      syncService.onEvent('peer-joined', (data) => {
        const d = data as { userId: string; displayName?: string };
        // defense-in-depth: backend excludes originator, but this guard
        // prevents self-inclusion if backend exclusion is missing or
        // a same-user multi-tab edge case produces a self-referential event
        if (d.userId === this.userId) return;
        if (!this.remoteParticipantMap.has(d.userId)) {
          this.remoteParticipantMap.set(d.userId, {
            userId: d.userId,
            displayName: d.displayName,
            hasAudio: false,
            hasVideo: false,
            videoStream: null,
          });
          this.notifyRemoteParticipantsChange();
        }
      }),
    );

    this.eventUnsubscribers.push(
      syncService.onEvent('peer-left', (data) => {
        const d = data as { userId: string };
        if (d.userId === this.userId) return;
        this.removeRemoteParticipant(d.userId);
      }),
    );

    // Presence-snapshot: seeds remoteParticipantMap on connect for late-joiners.
    // Idempotent merge — preserves hasAudio/hasVideo from any producer info
    // that arrived before the snapshot. Also consumes pre-existing producers
    // so late-joiners get audio/video without relying on REST fallback alone.
    this.eventUnsubscribers.push(
      syncService.onEvent('presence-snapshot', (data) => {
        const d = data as {
          participants?: Array<{ userId: string; displayName?: string }>;
          producers?: Array<{ producerId: string; kind: string; userId: string }>;
        };
        if (d.participants) {
          for (const p of d.participants) {
            if (p.userId === this.userId) continue;
            const existing = this.remoteParticipantMap.get(p.userId);
            if (!existing) {
              this.remoteParticipantMap.set(p.userId, {
                userId: p.userId,
                displayName: p.displayName,
                hasAudio: false,
                hasVideo: false,
                videoStream: null,
              });
            } else if (p.displayName && !existing.displayName) {
              existing.displayName = p.displayName;
            }
          }
        }
        // Consume pre-existing producers from the snapshot (late-joiner catch-up)
        if (d.producers) {
          for (const p of d.producers) {
            if (p.userId === this.userId) continue;
            if (this.knownProducerIds.has(p.producerId)) continue;
            // Don't await — fire-and-forget to avoid blocking SSE event processing
            this.consumeRemoteProducer(p.producerId, p.kind, p.userId).catch(err => {
              logger.warn('[MediaService] Failed to consume snapshot producer', {
                producerId: p.producerId, kind: p.kind, userId: p.userId,
                error: { message: err instanceof Error ? err.message : String(err) },
              });
            });
          }
        }
        this.notifyRemoteParticipantsChange();
      }),
    );

    // Handle webrtc renegotiation when mediasoup worker restarts
    this.eventUnsubscribers.push(
      syncService.onEvent('webrtc:renegotiate', () => {
        logger.info('[MediaService] webrtc:renegotiate received — restarting transports');
        this.handleWebrtcRenegotiate();
      }),
    );
  }

  setUserId(userId: string) {
    this.userId = userId;
  }

  setMode(mode: DiarizationMode) {
    this.mode = mode;
  }

  setLanguage(lang: string) {
    logger.info(`Language set to: ${lang}`);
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

  onParticipantsChanged(callback: (participants: ParticipantView[]) => void) {
    this.onParticipantsChangedCallbacks.add(callback);
    return () => this.onParticipantsChangedCallbacks.delete(callback);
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
   * Pass a MediaStreamTrack to swap the mic input with a synthetic audio source.
   * Pass null to restore the original mic track.
   *
   * Currently unused by the End-Poem harness — retained as a generic synthetic-track
   * swap API for future use cases (e.g. screen-reader audio injection, deliberate
   * jitter testing). Was previously called by the capture_audio WebMCP tool, deleted
   * in Phase 6 / Sprint 3 in favor of the per-Chrome-process fake-device approach.
   */
  async replaceAudioTrack(track: MediaStreamTrack | null): Promise<boolean> {
    if (!this.audioProducer) {
      logger.warn('[MediaService] replaceAudioTrack: no audio producer');
      return false;
    }
    if (this.audioProducer.paused) {
      logger.warn('[MediaService] replaceAudioTrack: audio producer is paused — injected audio would be silently swallowed');
      return false;
    }
    if (!this.audioTrack) {
      logger.warn('[MediaService] replaceAudioTrack: no original audio track to restore');
      return false;
    }
    if (track) {
      const producerTrack = track.clone();
      try {
        await this.audioProducer.replaceTrack({ track: producerTrack });
      } catch (e) {
        logger.warn('[MediaService] replaceAudioTrack: replaceTrack() rejected — producer may be closed or transport failed', { error: { message: e instanceof Error ? e.message : String(e) } });
        return false;
      }
      this.replacementTrack?.stop();
      this.replacementTrack = producerTrack;
      logger.info('[MediaService] Replaced audio track with synthetic source');
      return true;
    } else {
      if (this.audioTrack.readyState !== 'live') {
        logger.warn('[MediaService] replaceAudioTrack: original mic track not in live state — cannot restore');
        return false;
      }
      const originalClone = this.audioTrack.clone();
      try {
        await this.audioProducer.replaceTrack({ track: originalClone });
      } catch (e) {
        logger.warn('[MediaService] replaceAudioTrack: restore replaceTrack() rejected', { error: { message: e instanceof Error ? e.message : String(e) } });
        return false;
      }
      this.replacementTrack?.stop();
      this.replacementTrack = null;
      logger.info('[MediaService] Restored original microphone track');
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

    this.emitParticipants();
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

    this.emitParticipants();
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

    this.emitParticipants();
  }

  private emitParticipants(): void {
    const participants: ParticipantView[] = [];

    // Local participant — derived from local device state
    const localAudioTrack = this.audioTrack;
    const localAudioEnabled = localAudioTrack
      ? localAudioTrack.readyState === 'live' && localAudioTrack.enabled
      : false;
    participants.push({
      userId: this.userId,
      displayName: this.userId.slice(0, 8),
      videoStream: this.videoStream,
      isLocal: true,
      hasAudio: localAudioTrack !== null && localAudioTrack.readyState === 'live',
      hasVideo: this.videoTrack !== null && this.videoTrack.readyState === 'live',
      isAudioMuted: this.perUserMuted || this.globalMuted || !localAudioEnabled,
    });

    // Remote participants — videoStream now owned by MediaService via remoteParticipantMap
    for (const [, rp] of this.remoteParticipantMap) {
      participants.push({
        userId: rp.userId,
        displayName: rp.displayName || rp.userId.slice(0, 8),
        videoStream: rp.videoStream ?? null,
        isLocal: false,
        hasAudio: rp.hasAudio,
        hasVideo: rp.hasVideo,
        isAudioMuted: false,
      });
    }

    // Sprint 6: single-source-of-truth callback
    this.onParticipantsChangedCallbacks.forEach(cb => cb(participants));

    // Backward compat: also fire the legacy onRemoteParticipants for transitional consumers
    const remoteStates: RemoteParticipantState[] = [];
    for (const [, rp] of this.remoteParticipantMap) {
      remoteStates.push({ ...rp });
    }
    this.onRemoteParticipantsCallbacks.forEach(cb => cb(remoteStates));
  }

  private notifyRemoteParticipantsChange() {
    this.emitParticipants();
  }

  private async consumeExistingProducers(headers: Record<string, string>) {
    try {
      const { data: producers } = await axios.get<Array<{ producerId: string; kind: string; userId: string }>>(
        `/api/v1/webrtc/${this.lobbyId}/producers`, { headers }
      );

      if (!Array.isArray(producers)) return;

      for (const p of producers) {
        if (!p.userId || p.userId === this.userId) continue;
        await this.consumeRemoteProducer(p.producerId, p.kind, p.userId, headers);
      }
    } catch (err) {
      logger.warn('[MediaService] Failed to fetch existing producers', { error: { message: err instanceof Error ? err.message : String(err) } });
    }
  }

  async consumeRemoteProducer(producerId: string, kind: string, userId: string, headers?: Record<string, string>) {
    if (!this.recvTransport) {
      logger.info(`[MediaService] consumeRemoteProducer enqueued — recvTransport not ready (kind=${kind}, userId=${userId}, producerId=${producerId})`);
      this.pendingRemoteProducers.push({ producerId, kind, userId });
      return;
    }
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

      // Extract the track — available synchronously in mediasoup-client 3.20.0
      const track = consumer.track;
      if (!track) {
        logger.warn(`[MediaService] consumeRemoteProducer: consumer.track is null for kind=${kind} userId=${userId} producerId=${producerId} — cannot forward`);
        return;
      }

      // Update participant state (after track confirmed, before emit so stream is included)
      const existing = this.remoteParticipantMap.get(userId) || { userId, hasAudio: false, hasVideo: false, videoStream: null };
      if (kind === 'video') {
        existing.hasVideo = true;
        existing.videoStream = new MediaStream([track]);
        logger.info(`[MediaService] Remote video consumed: userId=${userId} producerId=${producerId} track=${track.id}`);
        this.onRemoteVideoTrackCallbacks.forEach(cb => cb(track, userId));
      } else if (kind === 'audio') {
        existing.hasAudio = true;
        this.onRemoteAudioTrackCallbacks.forEach(cb => cb(track, userId));
      }
      this.remoteParticipantMap.set(userId, existing);
      this.notifyRemoteParticipantsChange();

      consumer.on('trackended', () => {
        this.knownProducerIds.delete(producerId);
        this.remoteConsumers.delete(producerId);
        const rp = this.remoteParticipantMap.get(userId);
        if (rp) rp.videoStream = null;
      });

      consumer.on('transportclose', () => {
        this.knownProducerIds.delete(producerId);
        this.remoteConsumers.delete(producerId);
        const rp = this.remoteParticipantMap.get(userId);
        if (rp) rp.videoStream = null;
      });

      // mediasoup-client Consumer does not emit 'producerclose';
      // the server-side producer-close propagates via SSE peer-left or
      // the stopVideo → removeRemoteProducer path on the owner's client.
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const axiosStatus = (err as { response?: { status: number } })?.response?.status;
      logger.warn(`[MediaService] Failed to consume remote ${kind} producer ${producerId}`, {
        error: { message },
        axiosStatus,
        kind,
        userId,
        producerId,
        hasRecvTransport: this.recvTransport !== null,
        hasDevice: this.device !== null,
      });
      this.onStatusCallbacks.forEach(cb => cb('error', `Failed to consume remote ${kind}: ${message}`));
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

  private async drainPendingRemoteProducers(headers?: Record<string, string>): Promise<void> {
    if (this.pendingRemoteProducers.length === 0) return;
    logger.info(`[MediaService] Draining ${this.pendingRemoteProducers.length} pending remote producers`);
    const pending = this.pendingRemoteProducers.splice(0);
    for (const p of pending) {
      await this.consumeRemoteProducer(p.producerId, p.kind, p.userId, headers);
    }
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

  async start(audioDeviceId?: string, existing?: { audioTrack?: MediaStreamTrack; audioStream?: MediaStream; videoTrack?: MediaStreamTrack; videoStream?: MediaStream }) {
    if (this._startPromise) {
      logger.info('[MediaService] start() already in progress, waiting...');
      return this._startPromise;
    }

    this._startPromise = this._doStart(audioDeviceId, existing);
    try {
      await this._startPromise;
    } finally {
      this._startPromise = null;
    }
  }

  private async _doStart(audioDeviceId?: string, existing?: { audioTrack?: MediaStreamTrack; audioStream?: MediaStream; videoTrack?: MediaStreamTrack; videoStream?: MediaStream }) {
    try {
      logger.info('[MediaService] Starting...', { lobbyId: this.lobbyId, userId: this.userId, audioDeviceId });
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
        logger.info(`[MediaService] Send transport ICE state: ${state}`);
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

      // Drain any producers that arrived via SSE before recvTransport was ready
      await this.drainPendingRemoteProducers(headers);

      this.recvTransport.on('connectionstatechange', (state: string) => {
        logger.info(`[MediaService] Recv transport ICE state: ${state}`);
      });

      this.recvTransport.on('connect', ({ dtlsParameters }: { dtlsParameters: mediasoupTypes.DtlsParameters }, callback: () => void, errback: (error: Error) => void) => {
        const t = this.recvTransport;
        if (!t) return errback(new Error('RecvTransport is missing'));

        axios.post(`/api/v1/webrtc/transport/${t.id}/connect`, { dtlsParameters }, { headers })
          .then(() => callback())
          .catch(err => errback(err instanceof Error ? err : new Error(String(err))));
      });

      // Capture audio (reuses existing track when provided for renegotiation)
      await this.captureAudio(audioDeviceId, existing?.audioTrack, existing?.audioStream);

      // Capture video (reuses existing track when provided for renegotiation)
      await this.captureVideo(existing?.videoTrack, existing?.videoStream);

      // Consume existing producers in the lobby (late-joiner case)
      await this.consumeExistingProducers(headers);

      this.onStatusCallbacks.forEach(cb => cb('ready', 'Connected'));
    } catch (err) {
      const error = err as Error;
      logger.error('[MediaService] Failed to start', { error: { message: error instanceof Error ? error.message : String(error) } });
      this.onStatusCallbacks.forEach(cb => cb('error', error.message || 'Connection failed'));
    }
  }

  private async captureAudio(deviceId?: string, existingTrack?: MediaStreamTrack, existingStream?: MediaStream) {
    if (existingTrack && existingStream) {
      this.audioStream = existingStream;
      this.audioTrack = existingTrack;
    } else {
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
    }

    const producerTrack = this.audioTrack.clone();
    if (this.transport) {
      this.audioProducer = await this.transport.produce({ track: producerTrack });
      logger.info('[MediaService] Audio producer created:', { id: this.audioProducer.id, paused: this.audioProducer.paused });

      // Monitor producer stats to verify RTP is flowing
      const statsInterval = setInterval(async () => {
        try {
          // mediasoup-client stats boundary — Producer.getStats() returns RTCStatsReport; narrow for score + byteCount access
          const rawStats = await this.audioProducer?.getStats();
          const stats = rawStats as unknown as Array<{ score?: number; byteCount?: number }>;
          const score = stats?.[0]?.score;
          logger.info('[MediaService] Audio producer stats:', { score, byteCount: stats?.[0]?.byteCount });
        } catch { /* stats not available yet */ }
      }, 3000);
      setTimeout(() => clearInterval(statsInterval), 15000);
    }

    await this.setupVolumeMonitoring(this.audioStream);
  }

  private async captureVideo(existingTrack?: MediaStreamTrack, existingStream?: MediaStream) {
    try {
      if (existingTrack && existingStream) {
        this.videoStream = existingStream;
        this.videoTrack = existingTrack;
      } else {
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
          logger.warn('[MediaService] No video track found');
          return;
        }
        this.videoTrack = track;
      }

      if (this.transport && this.videoTrack) {
        this.videoProducer = await this.transport.produce({
          track: this.videoTrack,
          codecOptions: { videoGoogleStartBitrate: 300 }
        });
        logger.info(`[MediaService] Video producer created: id=${this.videoProducer.id} userId=${this.userId} lobbyId=${this.lobbyId}`);
      }

      if (this.videoStream) {
        this.onVideoStreamCallbacks.forEach(cb => cb(this.videoStream));
      }
    } catch (err) {
      logger.warn('[MediaService] Video capture failed (non-fatal)', { error: { message: err instanceof Error ? err.message : String(err) } });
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
      logger.error('[MediaService] Failed to setup volume monitoring', { error: { message: e instanceof Error ? e.message : String(e) } });
    }
  }

  stopVideo() {
    this.videoProducer?.close();
    this.videoProducer = null;
    this.videoTrack?.stop();
    this.videoTrack = null;
    this.videoStream?.getTracks().forEach(t => t.stop());
    this.videoStream = null;
    this.onVideoStreamCallbacks.forEach(cb => cb(null));
    this.emitParticipants();
  }

  async startVideo() {
    await this.captureVideo();
  }

  get isVideoActive(): boolean {
    return this.videoStream !== null && this.videoTrack !== null;
  }

  /**
   * Handles mediasoup worker restart by tearing down transports without
   * stopping the user's local MediaStream tracks. The same audio/video tracks
   * are fed into new producers on the renegotiated mediasoup router.
   *
   * Recovery semantics: transports and producers are torn down and re-created;
   * active audio/video flows blip for one RTT (typically ~100–500ms on LAN).
   * No getUserMedia re-prompt is triggered; existing permissions are preserved.
   */
  private async handleWebrtcRenegotiate(): Promise<void> {
    this.onStatusCallbacks.forEach(cb => cb('reconnecting', 'Worker restarted — renegotiating transports...'));

    // Snapshot existing tracks before teardown (don't stop them — reuse)
    const existingAudioTrack = this.audioTrack;
    const existingVideoTrack = this.videoTrack;
    const existingAudioStream = this.audioStream;
    const existingVideoStream = this.videoStream;

    // Close producers without stopping their source tracks
    this.audioProducer?.close();
    this.audioProducer = null;
    this.videoProducer?.close();
    this.videoProducer = null;

    for (const consumer of this.remoteConsumers.values()) {
      consumer.close();
    }
    this.remoteConsumers.clear();
    this.knownProducerIds.clear();
    this.remoteParticipantMap.clear();

    this.recvTransport?.close();
    this.recvTransport = null;
    this.transport?.close();
    this.transport = null;

    // Clear ownership references (tracks survive)
    this.audioStream = null;
    this.audioTrack = null;
    this.videoStream = null;
    this.videoTrack = null;

    if (this.volumeInterval) clearInterval(this.volumeInterval);
    void this.audioContext?.close().catch(() => {});
    this.audioContext = null;
    this.analyser = null;

    this.onVideoStreamCallbacks.forEach(cb => cb(null));

    // Re-initialize against the new router, reusing existing tracks
    await this.start(undefined, {
      audioTrack: existingAudioTrack ?? undefined,
      audioStream: existingAudioStream ?? undefined,
      videoTrack: existingVideoTrack ?? undefined,
      videoStream: existingVideoStream ?? undefined,
    });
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
    for (const unsub of this.eventUnsubscribers) unsub();
    this.eventUnsubscribers = [];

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
