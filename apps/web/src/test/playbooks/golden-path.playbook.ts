import type { LivePlaybookDefinition } from '../../lib/live-playbook';

export const goldenPathPlaybook: LivePlaybookDefinition = {
  name: 'Golden Path',
  description: 'Auth → lobby → audio → transcription → distiller → canvas: full pipeline smoke test',
  steps: [
    {
      tool: 'authenticate',
      description: 'Log in via OAuth (redirects to provider, agent follows redirect back to app)',
      params: { authprovider: 'google' },
    },
    {
      tool: 'create_lobby',
      description: 'Create a new whiteboard lobby for the test',
      params: { name: 'Golden Path Test' },
    },
    {
      tool: 'get_panel_state',
      description: 'Verify floating panels are present after lobby creation',
      expectContains: { panels: [{ title: 'Participants (1)', dockSide: 'left' }, { title: 'Transcript', dockSide: 'right' }] },
    },
    {
      tool: 'toggle_video',
      description: 'Toggle video camera on to verify camera pipeline',
      expect: { active: true },
    },
    {
      tool: 'play_test_audio',
      description: 'Play the golden path WAV through AudioContext so microphone captures it for transcription',
      params: { url: '/test-assets/golden-path.wav' },
      expect: { success: true },
    },
    {
      tool: 'get_transcript',
      description: 'Poll until transcription captures the spoken "hello world" instruction',
      poll: { intervalMs: 2000, timeoutMs: 60000 },
      expectContains: { entries: [{ text: 'hello world' }] },
    },
    {
      tool: 'get_canvas_shapes',
      description: 'Poll until the distiller creates a shape with "hello world" text on the canvas',
      poll: { intervalMs: 3000, timeoutMs: 120000 },
      expectContains: { shapes: [{ props: { text: 'hello world' } }] },
    },
  ],
};
