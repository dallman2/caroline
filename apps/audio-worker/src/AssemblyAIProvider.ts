import { AssemblyAI } from 'assemblyai';
import { logger } from '@caroline/shared';
import { transcriptionErrors } from './metrics';

export interface TranscriptionUtterance {
  text: string;
  confidence: number;
  participantId: string;
  speaker: string;
  lobbyId: string;
  timestamp: number;
  isFinal: boolean;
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
    try {
      logger.info('Calling AssemblyAI transcribe', {
        extra: { lobbyId, participantId, audioBytes: audioBuffer.length }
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
          confidence: transcript.confidence
        } 
      });

      return [{
        text: transcript.text,
        confidence: transcript.confidence || 1.0,
        participantId,
        speaker: participantId,
        lobbyId,
        timestamp: Date.now(),
        isFinal: true
      }];
    } catch (error) {
      transcriptionErrors.inc({ type: 'batch_transcribe' });
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('AssemblyAI transcription error', { 
        error: { message }, 
        extra: { lobbyId, participantId } 
      });
      return [];
    }
  }
}
