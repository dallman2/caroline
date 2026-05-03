import { AssemblyAI, RealtimeTranscriber } from 'assemblyai';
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

  async createRealtimeTranscriber(
    lobbyId: string,
    participantId: string,
    onTranscript: (utterance: TranscriptionUtterance) => void
  ): Promise<RealtimeTranscriber> {
    const transcriber = this.client.realtime.transcriber({
      sampleRate: 16000,
    });

    transcriber.on('open', ({ sessionId }) => {
      logger.info(`AssemblyAI Real-time session opened`, { extra: { sessionId, lobbyId, participantId } });
    });

    transcriber.on('error', (error) => {
      logger.error('AssemblyAI Real-time error', { 
        error: { message: error.message }, 
        extra: { lobbyId, participantId } 
      });
    });

    transcriber.on('transcript', (transcript) => {
      if (!transcript.text) return;

      onTranscript({
        text: transcript.text,
        confidence: (transcript as any).confidence || 1.0,
        participantId,
        lobbyId,
        timestamp: Date.now(),
        isFinal: transcript.message_type === 'FinalTranscript'
      });
    });

    transcriber.on('close', (code, reason) => {
        logger.info(`AssemblyAI Real-time session closed`, { extra: { code, reason, lobbyId, participantId } });
    });

    await transcriber.connect();
    return transcriber;
  }
}
