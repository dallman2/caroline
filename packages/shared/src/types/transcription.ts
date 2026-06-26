export type TranscriptionTier = 'tier-1-whisper' | 'tier-2-webspeech' | 'cloud-provider';
export type DiarizationMode = 'per-mic' | 'shared-mic';

// Under per-mic diarization, each browser tab has its own mediasoup audio producer
// and the audio worker transcribes each producer's stream independently via AssemblyAI.
// In this model, `speaker` is always identical to `participantId` — the producing user's
// ID. The `speaker` field exists for future shared-mic mode where AssemblyAI would
// provide distinct speaker labels via its diarization API.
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
