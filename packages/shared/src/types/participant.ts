// ParticipantView — canonical participant state emitted by MediaService.
// This is the SINGLE source of truth for participant membership and A/V state
// in the web client (Sprint 6 consolidation).
export interface ParticipantView {
  userId: string;
  displayName: string;
  videoStream: MediaStream | null;
  isLocal: boolean;
  hasAudio: boolean;
  hasVideo: boolean;
  isAudioMuted: boolean;
}
