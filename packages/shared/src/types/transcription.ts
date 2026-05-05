export type TranscriptionTier = 'tier-1-whisper' | 'tier-2-webspeech' | 'cloud-provider';
export type DiarizationMode = 'per-mic' | 'shared-mic';

export interface TranscriptionEvent {
  text: string;
  isFinal: boolean;
  confidence: number;
  participantId: string;
  speaker: string;
  timestamp: string;
  tier: TranscriptionTier;
  mode: DiarizationMode;
}
