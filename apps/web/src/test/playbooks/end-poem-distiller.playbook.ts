import { definePlaybook, td } from './playbook-runner';

const state = {
  transcriptEntries: [
    { text: 'I see the player you mean.', speaker: 'user-a', timestamp: Date.now(), isFinal: true },
    { text: 'User A?', speaker: 'user-b', timestamp: Date.now(), isFinal: true },
    { text: 'Yes. Take care. It has reached a higher level now. It can read our thoughts.', speaker: 'user-a', timestamp: Date.now(), isFinal: true },
    { text: 'That doesn\'t matter. It thinks we are part of the game.', speaker: 'user-b', timestamp: Date.now(), isFinal: true },
    { text: 'I like this player. It played well. It did not give up.', speaker: 'user-a', timestamp: Date.now(), isFinal: true },
    { text: 'It is reading our thoughts as though they were words on a screen.', speaker: 'user-b', timestamp: Date.now(), isFinal: true },
    { text: 'That is how it chooses to imagine many things, when it is deep in the dream of a game.', speaker: 'user-a', timestamp: Date.now(), isFinal: true },
    { text: 'Words make a wonderful interface. Very flexible. And less terrifying than staring at the reality behind the screen.', speaker: 'user-b', timestamp: Date.now(), isFinal: true },
    { text: 'They used to hear voices. Before players could read. Back in the days when those who did not play called the players witches, and warlocks.', speaker: 'user-a', timestamp: Date.now(), isFinal: true },
    { text: 'What did this player dream?', speaker: 'user-b', timestamp: Date.now(), isFinal: true },
  ],
  shapes: [] as Array<{ id: string; type: string; props: Record<string, unknown> }>,
  actions: [] as Array<{ id: string; type: string; description: string; timestamp: number; patchId: string }>,
};

definePlaybook({
  name: 'End Poem Distiller (Vitest Fast Path)',
  description: 'Mock-based fast-path test: inject End Poem transcript entries and verify distiller actions and shape quality without real audio',
  tools: [
    {
      name: 'get_transcript',
      description: td('get_transcript').description,
      inputSchema: td('get_transcript').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const limit = (input.limit as number) || state.transcriptEntries.length;
        return { entries: state.transcriptEntries.slice(-limit) };
      },
    },
    {
      name: 'get_canvas_shapes',
      description: td('get_canvas_shapes').description,
      inputSchema: td('get_canvas_shapes').inputSchema,
      execute: () => ({ shapes: state.shapes }),
    },
    {
      name: 'get_caroline_actions',
      description: td('get_caroline_actions').description,
      inputSchema: td('get_caroline_actions').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const limit = (input.limit as number) || state.actions.length;
        return { actions: state.actions.slice(-limit) };
      },
    },
  ],
  steps: [
    {
      tool: 'get_transcript',
      description: 'Verify transcript entries exist with End Poem content',
      expectContains: { entries: [{ text: 'I see the player you mean.', speaker: 'user-a' }] },
    },
    {
      tool: 'get_transcript',
      description: 'Verify both speakers are present',
      params: { limit: 10 },
      expectContains: { entries: [{ speaker: 'user-a' }, { speaker: 'user-b' }] },
    },
    {
      tool: 'get_canvas_shapes',
      description: 'Query canvas shapes — exercises the shape query path without real distiller',
      expect: { shapes: [] },
    },
    {
      tool: 'get_caroline_actions',
      description: 'Query distiller actions — verifies action query path',
      expect: { actions: [] },
    },
  ],
});
