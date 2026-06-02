import { definePlaybook, td } from './playbook-runner';

const state = {
  mode: 'per-mic' as string,
  language: 'en',
  entries: [
    { text: 'Hello world', speaker: 'user-1', timestamp: Date.now(), isFinal: true },
    { text: 'This is a test', speaker: 'user-2', timestamp: Date.now(), isFinal: true },
    { text: 'Interim speech...', speaker: 'user-1', timestamp: Date.now(), isFinal: false },
  ],
};

definePlaybook({
  name: 'Transcription',
  description: 'Read transcript entries, query caroline actions, and reconfigure transcription settings',
  tools: [
    {
      name: 'get_transcript',
      description: td('get_transcript').description,
      inputSchema: td('get_transcript').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const limit = (input.limit as number) || state.entries.length;
        return { entries: state.entries.slice(-limit) };
      },
    },
    {
      name: 'get_caroline_actions',
      description: td('get_caroline_actions').description,
      inputSchema: td('get_caroline_actions').inputSchema,
      execute: () => ({
        actions: [
          { id: 'act-1', type: 'shape_create', description: 'Created geo shape', timestamp: Date.now(), patchId: 'patch-1' },
          { id: 'act-2', type: 'shape_delete', description: 'Deleted stale shape', timestamp: Date.now(), patchId: 'patch-2' },
        ],
      }),
    },
    {
      name: 'set_transcription_mode',
      description: td('set_transcription_mode').description,
      inputSchema: td('set_transcription_mode').inputSchema,
      execute: (input: Record<string, unknown>) => {
        state.mode = input.mode as string;
        return { mode: state.mode };
      },
    },
    {
      name: 'set_transcription_language',
      description: td('set_transcription_language').description,
      inputSchema: td('set_transcription_language').inputSchema,
      execute: (input: Record<string, unknown>) => {
        state.language = input.language as string;
        return { language: state.language };
      },
    },
  ],
  steps: [
    {
      tool: 'get_transcript', description: 'Read recent transcript entries',
      expectContains: { entries: [{ text: 'Hello world' }] },
    },
    {
      tool: 'get_transcript', description: 'Read limited transcript entries',
      params: { limit: 1 },
      expectContains: { entries: [{ text: 'Interim speech...', isFinal: false }] },
    },
    {
      tool: 'get_caroline_actions', description: 'Query distiller actions',
      expectContains: { actions: [{ id: 'act-1', type: 'shape_create' }] },
    },
    {
      tool: 'set_transcription_mode', description: 'Switch to shared-mic', params: { mode: 'shared-mic' },
      expect: { mode: 'shared-mic' },
    },
    {
      tool: 'set_transcription_language', description: 'Switch to Spanish', params: { language: 'es' },
      expect: { language: 'es' },
    },
    {
      tool: 'set_transcription_mode', description: 'Switch back to per-mic', params: { mode: 'per-mic' },
      expect: { mode: 'per-mic' },
    },
    {
      tool: 'set_transcription_language', description: 'Switch to Japanese', params: { language: 'ja' },
      expect: { language: 'ja' },
    },
  ],
});
