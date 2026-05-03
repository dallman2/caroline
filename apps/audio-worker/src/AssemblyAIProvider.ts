import { AssemblyAI } from 'assemblyai';
import { logger } from '@caroline/shared';

export interface TranscriptionUtterance {
  text: string;
  confidence: number;
  participantId: string;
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
      const transcript = await this.client.transcripts.transcribe({
        audio: audioBuffer,
        language_code: 'en'
      });

      if (!transcript.text) return [];

      return [{
        text: transcript.text,
        confidence: transcript.confidence || 1.0,
        participantId,
        lobbyId,
        timestamp: Date.now(),
        isFinal: true
      }];
    } catch (error: any) {
      logger.error('AssemblyAI Batch Transcription error', { 
        error: { message: error.message }, 
        extra: { lobbyId, participantId } 
      });
      return [];
    }
  }
}
