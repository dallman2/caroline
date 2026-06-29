/**
 * Canonical set of field names the audio worker inserts into Redis XADD.
 * Synchronized with the actual XADD call site in TranscriptionManager.ts.
 * Any field added or removed here MUST match the worker's call site.
 */
export const UTTERANCE_STREAM_FIELDS = [
  'userId',
  'speaker',
  'type',
  'content',
  'timestamp',
  'utteranceId',
] as const;

export type UtteranceStreamField = (typeof UTTERANCE_STREAM_FIELDS)[number];
