import type { MultiParticipantPlaybookDefinition } from '../../lib/live-playbook';

export const multiParticipantPlaybook: MultiParticipantPlaybookDefinition = {
  name: 'Multi-Participant',
  description: 'Two participants → lobby → audio → transcription → distiller → canvas → video: full multi-participant pipeline smoke test',
  auth: {
    methods: ['jwt', 'oauth'],
    jwt: {
      description: 'JWT token injection — no real accounts needed. Backend trusts any valid JWT signed with JWT_SECRET.',
      secretEnv: 'JWT_SECRET',
      tokenKey: 'caroline_token',
      tokenPayload: 'sub=userId, email=email',
      instructions: 'For each participant, generate a JWT with payload { sub: participant.userId, email: participant.email } signed with JWT_SECRET (expiresIn: 7d). Set localStorage[tokenKey] = token in the browser context BEFORE navigating to the app. Then navigate to the app root — the token is picked up automatically. Skip preAuthSteps.',
    },
    oauth: {
      description: 'Real OAuth login — uses Google (User A) and GitHub (User B) accounts for cross-provider test.',
      providers: 'google (User A) + github (User B)',
      instructions: 'Each participant uses a pre-authenticated browser profile (login to Google/GitHub once beforehand). Navigate browser context to app root, complete preAuthSteps by invoking the authenticate tool with the participant\'s authprovider — the OAuth redirect flow completes via the pre-authenticated session. After redirect back to app, execute the participant\'s steps.',
    },
  },
  participants: [
    {
      name: 'User A',
      email: 'user-a@caroline.dev',
      userId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      authprovider: 'google',
      preAuthSteps: [
        {
          tool: 'authenticate',
          description: 'Log in via Google OAuth (agent follows redirect through pre-authenticated session back to app)',
          params: { authprovider: 'google' },
        },
      ],
      steps: [
        {
          tool: 'create_lobby',
          description: 'Create a new whiteboard lobby for the multi-participant test',
          params: { name: 'Multi-Participant Test' },
        },
        {
          tool: 'get_panel_state',
          description: 'Verify floating panels are present with single participant (User B has not joined yet)',
          expectContains: { panels: [{ title: 'Participants (1)', dockSide: 'left' }, { title: 'Transcript', dockSide: 'right' }] },
        },
        {
          tool: 'toggle_video',
          description: 'Toggle video camera on for User A',
          expect: { active: true },
        },
        {
          tool: 'play_test_audio',
          description: 'User A plays the golden path WAV through AudioContext so mic captures "hello world"',
          params: { url: '/test-assets/golden-path.wav' },
          expectContains: { success: true },
        },
      ],
    },
    {
      name: 'User B',
      email: 'user-b@caroline.dev',
      userId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      authprovider: 'github',
      preAuthSteps: [
        {
          tool: 'authenticate',
          description: 'Log in via GitHub OAuth (agent follows redirect through pre-authenticated session back to app)',
          params: { authprovider: 'github' },
        },
      ],
      steps: [
        {
          tool: 'join_lobby',
          description: 'Join the lobby created by User A. Agent populates lobbyId from User A\'s create_lobby result.',
          params: { lobbyId: '' },
        },
        {
          tool: 'get_panel_state',
          description: 'Verify floating panels show both participants',
          expectContains: { panels: [{ title: 'Participants (2)', dockSide: 'left' }, { title: 'Transcript', dockSide: 'right' }] },
        },
        {
          tool: 'toggle_video',
          description: 'Toggle video camera on for User B',
          expect: { active: true },
        },
        {
          tool: 'play_test_audio',
          description: 'User B plays the golden path WAV through AudioContext so mic captures "hello world"',
          params: { url: '/test-assets/golden-path.wav' },
          expectContains: { success: true },
        },
      ],
    },
  ],
  crossValidation: {
    description: 'Verify both participants\' utterances and video appear from User A\'s browser context',
    context: 'User A',
    steps: [
      {
        tool: 'get_video_state',
        description: 'Verify User A\'s camera is active and User B\'s video track has been received',
      },
      {
        tool: 'get_transcript',
        description: 'Poll until transcript has utterances from both speakers: User A (first) and User B (second). Speaker field contains userIds, not display names.',
        poll: { intervalMs: 2000, timeoutMs: 60000 },
        expectContains: { entries: [{ speaker: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', text: 'hello world' }, { speaker: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', text: 'hello world' }] },
      },
      {
        tool: 'get_canvas_shapes',
        description: 'Poll until distiller creates canvas shapes from both participants\' utterances. Text is extracted from richText into the root-level text field.',
        poll: { intervalMs: 3000, timeoutMs: 120000 },
        expectContains: { shapes: [{ text: 'hello world' }, { text: 'hello world' }] },
      },
      {
        tool: 'get_panel_state',
        description: 'Verify participant count remains 2 in the panel state',
        expectContains: { panels: [{ title: 'Participants (2)' }] },
      },
    ],
    domChecks: [
      {
        description: 'Verify both video tiles are rendered in ParticipantsSidebar (two <video> elements exist)',
        selector: '[data-panel-name="participants"] video',
        expectContains: { length: 2, 0: { tagName: 'VIDEO' }, 1: { tagName: 'VIDEO' } },
      },
    ],
  },
};
