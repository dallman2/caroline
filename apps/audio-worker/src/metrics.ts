import { Counter, Gauge, Histogram, register } from 'prom-client';

// Standard metrics
register.setDefaultLabels({
  service: 'caroline-audio-worker'
});

export const activeTranscriptions = new Gauge({
  name: 'audio_worker_active_transcriptions',
  help: 'Number of active transcription sessions'
});

export const rtpPacketsReceived = new Counter({
  name: 'audio_worker_rtp_packets_total',
  help: 'Total number of RTP packets received'
});

export const transcriptionErrors = new Counter({
  name: 'audio_worker_transcription_errors_total',
  help: 'Total number of transcription errors',
  labelNames: ['type']
});

export const transcriptionFailures = new Counter({
  name: 'transcription_failures_total',
  help: 'Total number of transcription failures after retries exhausted',
  labelNames: ['reason']
});

export const decodingDuration = new Histogram({
  name: 'audio_worker_decoding_duration_seconds',
  help: 'Time spent decoding Opus to PCM',
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1]
});

export const utteranceLatency = new Histogram({
  name: 'audio_worker_utterance_latency_seconds',
  help: 'Time from audio reception to utterance delivery',
  buckets: [0.1, 0.5, 1, 2, 5]
});

export const rtpParseErrors = new Counter({
  name: 'audio_worker_rtp_parse_errors_total',
  help: 'Total number of RTP packets that could not be parsed',
  labelNames: ['reason']
});

export const noRtpWarning = new Gauge({
  name: 'audio_worker_no_rtp_warning',
  help: 'Set to 1 when a producer has received zero RTP packets after 5s',
  labelNames: ['producerId', 'lobbyId', 'participantId']
});

export const realtimeTranscriptionErrors = new Counter({
  name: 'audio_worker_realtime_transcription_errors_total',
  help: 'Total number of RealtimeTranscriber session errors',
  labelNames: ['type']
});

export const realtimeReconnectAttempts = new Counter({
  name: 'audio_worker_realtime_reconnect_attempts_total',
  help: 'Total number of RealtimeTranscriber reconnect attempts'
});

export const realtimeReconnectExhausted = new Counter({
  name: 'audio_worker_realtime_reconnect_exhausted_total',
  help: 'Total number of exhausted RealtimeTranscriber reconnect sequences'
});
