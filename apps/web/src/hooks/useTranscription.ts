import { useEffect, useMemo, useState } from 'react';
import { TranscriptionService, type TranscriptionEvent } from '../services/transcription/TranscriptionService';

/**
 * Hook to use the transcription service in a component.
 */
export function useTranscription(lobbyId: string) {
  const [transcripts, setTranscripts] = useState<TranscriptionEvent[]>([]);
  const [isRecording, setIsRecording] = useState(false);

  const service = useMemo(() => new TranscriptionService(lobbyId), [lobbyId]);

  useEffect(() => {
    const unsubscribe = service.onTranscript((event) => {
      setTranscripts((prev) => {
        // If it's a final transcript, add it to the list.
        // If it's interim, we might want to handle it differently (replace the last interim).
        // For now, let's just keep the last 10 final transcripts.
        if (event.isFinal) {
          return [...prev.filter(t => t.isFinal), event].slice(-10);
        } else {
          // Replace previous interim with new one
          return [...prev.filter(t => t.isFinal), event];
        }
      });
    });

    return () => {
      unsubscribe();
      service.stop();
    };
  }, [service]);

  const startRecording = async () => {
    await service.start();
    setIsRecording(true);
  };

  const stopRecording = () => {
    service.stop();
    setIsRecording(false);
  };

  return {
    transcripts,
    isRecording,
    startRecording,
    stopRecording
  };
}
