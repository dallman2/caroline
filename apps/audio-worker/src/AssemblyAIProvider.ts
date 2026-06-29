import { AssemblyAI } from 'assemblyai';
import { logger } from '@caroline/shared';
import { transcriptionErrors, transcriptionFailures } from './metrics';

// Under per-mic diarization, each producer's audio is transcribed independently.
// `speaker` is always set equal to `participantId` — the producing user's ID.
// In future shared-mic mode, AssemblyAI's diarization API would provide distinct speaker labels.
export interface TranscriptionUtterance {
  text: string;
  confidence: number;
  participantId: string;
  speaker: string;
  lobbyId: string;
  timestamp: number;
  isFinal: boolean;
  utteranceId?: string;
  error?: string;
}

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 500;

function isTransientError(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests')) return true;
    if (msg.includes('econnrefused') || msg.includes('econnreset') || msg.includes('etimedout')) return true;
    if (msg.includes('socket hang up') || msg.includes('network')) return true;
    if (msg.includes('5')) return true; // 5xx server errors
  }
  return false;
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class AssemblyAIProvider {
  private client: AssemblyAI;

  constructor(apiKey: string) {
    if (!apiKey) {
      throw new Error('ASSEMBLYAI_API_KEY is required');
    }
    this.client = new AssemblyAI({ apiKey });
  }

  async transcribeChunk(
    audioBuffer: Buffer,
    lobbyId: string,
    participantId: string
  ): Promise<TranscriptionUtterance[]> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        logger.info('Calling AssemblyAI transcribe', {
          extra: { lobbyId, participantId, audioBytes: audioBuffer.length, attempt: attempt + 1 }
        });

        const transcript = await this.client.transcripts.transcribe({
          audio: audioBuffer,
          language_code: 'en',
          speech_models: ['universal-3-pro']
        });

        if (!transcript.text) {
          logger.warn('AssemblyAI returned empty transcript', { extra: { lobbyId, participantId } });
          return [];
        }

        logger.info('AssemblyAI transcription success', { 
          extra: { 
            lobbyId, 
            participantId, 
            textLength: transcript.text.length,
            confidence: transcript.confidence,
            attempt: attempt + 1,
          } 
        });

        return [{
          text: transcript.text,
          confidence: transcript.confidence || 1.0,
          participantId,
          speaker: participantId,
          lobbyId,
          timestamp: Date.now(),
          isFinal: true,
          utteranceId: `${participantId}:${Date.now()}`,
        }];
      } catch (error) {
        transcriptionErrors.inc({ type: 'batch_transcribe' });
        const message = error instanceof Error ? error.message : 'Unknown error';
        const retryable = isTransientError(error);

        if (attempt < MAX_RETRIES - 1 && retryable) {
          const backoff = BASE_DELAY_MS * Math.pow(2, attempt);
          logger.warn('AssemblyAI transient error, retrying', {
            error: { message },
            extra: { lobbyId, participantId, attempt: attempt + 1, delayMs: backoff }
          });
          await delay(backoff);
          continue;
        }

        transcriptionFailures.inc({ reason: retryable ? 'exhausted_retries' : 'non_transient' });
        logger.error('AssemblyAI transcription error', { 
          error: { message }, 
          extra: { lobbyId, participantId, retriesExhausted: attempt + 1 } 
        });

        return [{
          text: '',
          confidence: 0,
          participantId,
          speaker: participantId,
          lobbyId,
          timestamp: Date.now(),
          isFinal: false,
          error: message,
          utteranceId: `${participantId}:${Date.now()}`,
        }];
      }
    }

    return [];
  }
}
