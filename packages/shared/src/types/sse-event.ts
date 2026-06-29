import type { TranscriptionEvent } from './transcription';

export type SseEventType =
  | 'sync'
  | 'utterance'
  | 'history'
  | 'revoked'
  | 'peer-joined'
  | 'peer-left'
  | 'peer-producer'
  | 'peer-producer-closed'
  | 'presence-snapshot'
  | 'lobby:mute-requested'
  | 'lobby:unmute-requested'
  | 'lobby:consent-update'
  | 'lobby:unmuted'
  | 'webrtc:renegotiate'
  | 'error';

export interface SyncData {
  type: 'sync';
  data: string;
}

export interface UtteranceData {
  type: 'utterance';
  data: TranscriptionEvent;
}

export interface HistoryData {
  type: 'history';
  data: unknown[];
}

export interface RevokedData {
  type: 'revoked';
  data: string;
}

export interface PeerJoinedData {
  type: 'peer-joined';
  data: { userId: string; displayName?: string };
}

export interface PeerLeftData {
  type: 'peer-left';
  data: { userId: string };
}

export interface PeerProducerData {
  type: 'peer-producer';
  data: { producerId: string; kind: string; userId: string };
}

export interface PeerProducerClosedData {
  type: 'peer-producer-closed';
  data: { producerId: string; userId: string };
}

export interface MuteRequestedData {
  type: 'lobby:mute-requested';
  data: { initiatorId: string };
}

export interface UnmuteRequestedData {
  type: 'lobby:unmute-requested';
  data: { requesterId: string; pendingUserIds: string[] };
}

export interface ConsentUpdateData {
  type: 'lobby:consent-update';
  data: { consentedUserIds: string[]; pendingUserIds: string[] };
}

export interface UnmutedData {
  type: 'lobby:unmuted';
  data: Record<string, never>;
}

export interface WebrtcRenegotiateData {
  type: 'webrtc:renegotiate';
  data: { correlation_id: string };
}

export interface PresenceSnapshotData {
  type: 'presence-snapshot';
  data: { participants: Array<{ userId: string; displayName?: string }> };
}

export interface ErrorData {
  type: 'error';
  data: { code: string; message: string };
}

export type SseEvent =
  | SyncData
  | UtteranceData
  | HistoryData
  | RevokedData
  | PeerJoinedData
  | PeerLeftData
  | PeerProducerData
  | PeerProducerClosedData
  | PresenceSnapshotData
  | MuteRequestedData
  | UnmuteRequestedData
  | ConsentUpdateData
  | UnmutedData
  | WebrtcRenegotiateData
  | ErrorData;
