import { definePlaybook, td } from './playbook-runner';

const state = {
  isAudioMuted: false,
  globalMuted: false,
  awaitingConsent: false,
  initiatorId: '',
  consentedUserIds: [] as string[],
  pendingUserIds: [] as string[],
  isVideoOn: false,
};

definePlaybook({
  name: 'Media Controls',
  description: 'Exercise all media state transitions: mute, global mute, request unmute, consent, and video toggle',
  tools: [
    {
      name: 'toggle_mute',
      description: td('toggle_mute').description,
      inputSchema: td('toggle_mute').inputSchema,
      execute: () => {
        state.isAudioMuted = !state.isAudioMuted;
        return { muted: state.isAudioMuted };
      },
    },
    {
      name: 'global_mute',
      description: td('global_mute').description,
      inputSchema: td('global_mute').inputSchema,
      execute: () => {
        state.globalMuted = true;
        state.awaitingConsent = false;
        state.initiatorId = 'user-admin';
        state.consentedUserIds = [];
        state.pendingUserIds = ['user-1', 'user-2'];
        return { success: true, message: 'Global mute initiated' };
      },
    },
    {
      name: 'request_unmute',
      description: td('request_unmute').description,
      inputSchema: td('request_unmute').inputSchema,
      execute: () => {
        state.awaitingConsent = true;
        state.consentedUserIds = [];
        state.pendingUserIds = ['user-admin'];
        return { success: true, message: 'Unmute requested' };
      },
    },
    {
      name: 'consent_mute',
      description: td('consent_mute').description,
      inputSchema: td('consent_mute').inputSchema,
      execute: () => {
        state.consentedUserIds.push('user-1');
        state.pendingUserIds = state.pendingUserIds.filter((u) => u !== 'user-1');
        return { success: true, message: 'Consent registered' };
      },
    },
    {
      name: 'toggle_video',
      description: td('toggle_video').description,
      inputSchema: td('toggle_video').inputSchema,
      execute: () => {
        state.isVideoOn = !state.isVideoOn;
        return { active: state.isVideoOn };
      },
    },
  ],
  steps: [
    { tool: 'toggle_mute', description: 'Mute local audio', expect: { muted: true } },
    { tool: 'toggle_mute', description: 'Unmute local audio', expect: { muted: false } },
    { tool: 'toggle_mute', description: 'Mute again', expect: { muted: true } },
    { tool: 'global_mute', description: 'Initiate global mute', expect: { success: true, message: 'Global mute initiated' } },
    { tool: 'request_unmute', description: 'Request lift of global mute', expect: { success: true, message: 'Unmute requested' } },
    { tool: 'consent_mute', description: 'Consent to unmute', expect: { success: true, message: 'Consent registered' } },
    { tool: 'toggle_video', description: 'Toggle video on', expect: { active: true } },
    { tool: 'toggle_video', description: 'Toggle video off', expect: { active: false } },
  ],
});
