import { AssemblyAI, StreamingTranscriber } from 'assemblyai';
import { logger } from '@caroline/shared';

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

export class AssemblyAIProvider {
  private client: AssemblyAI;

  constructor(apiKey: string) {
    if (!apiKey) {
      throw new Error('ASSEMBLYAI_API_KEY is required');
    }
    this.client = new AssemblyAI({ apiKey });
  }

  createStreamingTranscriber(params: {
    lobbyId: string;
    participantId: string;
    speechModel: string;
  }): StreamingTranscriber {
    logger.info('Creating StreamingTranscriber', {
      extra: { lobbyId: params.lobbyId, participantId: params.participantId, speechModel: params.speechModel },
    });
    return this.client.streaming.transcriber({
      sampleRate: 16_000,
      speechModel: params.speechModel as 'universal-streaming-english' | 'universal-streaming-multilingual' | 'u3-rt-pro' | 'whisper-rt' | 'u3-pro',
      formatTurns: true,
    });
  }
}
