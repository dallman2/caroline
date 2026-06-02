import { definePlaybook, td } from './playbook-runner';

const colorMode = { value: 'dark-whiteboard' };

const debugState = {
  automergeDoc: { whiteboard: { records: { count: 12 } } },
  queue: ['job-1', 'job-2', 'job-3'],
  lastSync: Date.now(),
  connections: 5,
};

definePlaybook({
  name: 'Settings & Debug',
  description: 'Configure app settings and inspect debug state',
  tools: [
    {
      name: 'configure_devices',
      description: 'Select audio and video input devices for the facility',
      inputSchema: {
        type: 'object',
        properties: {
          audio_device: { type: 'string', description: 'Audio input device ID' },
          video_device: { type: 'string', description: 'Video input device ID' },
        },
      },
      execute: (input: Record<string, unknown>) => ({
        audio: input.audio_device || 'default',
        video: input.video_device || 'default',
      }),
    },
    {
      name: 'set_color_mode',
      description: td('set_color_mode').description,
      inputSchema: td('set_color_mode').inputSchema,
      execute: (input: Record<string, unknown>) => {
        colorMode.value = input.mode as string;
        return { mode: colorMode.value };
      },
    },
    {
      name: 'get_debug_state',
      description: td('get_debug_state').description,
      inputSchema: td('get_debug_state').inputSchema,
      execute: () => ({
        automergeDocSize: 12,
        distillerQueueLength: debugState.queue.length,
        activeConnections: debugState.connections,
        lastSyncTimestamp: debugState.lastSync,
      }),
    },
    {
      name: 'get_automerge_state',
      description: td('get_automerge_state').description,
      inputSchema: td('get_automerge_state').inputSchema,
      execute: () => ({ doc: debugState.automergeDoc }),
    },
    {
      name: 'get_distiller_queue',
      description: td('get_distiller_queue').description,
      inputSchema: td('get_distiller_queue').inputSchema,
      execute: () => ({
        queueLength: debugState.queue.length,
        queuedJobs: debugState.queue,
      }),
    },
    {
      name: 'get_lobby_metrics',
      description: td('get_lobby_metrics').description,
      inputSchema: td('get_lobby_metrics').inputSchema,
      execute: () => ({
        automergeDocSize: 0,
        distillerQueueLength: 0,
        activeConnections: debugState.connections,
        lastSyncTimestamp: debugState.lastSync,
      }),
    },
  ],
  steps: [
    {
      tool: 'configure_devices', description: 'Select audio and video devices',
      params: { audio_device: 'mic-001', video_device: 'cam-002' },
      expect: { audio: 'mic-001', video: 'cam-002' },
    },
    {
      tool: 'set_color_mode', description: 'Switch to light whiteboard', params: { mode: 'light-whiteboard' },
      expect: { mode: 'light-whiteboard' },
    },
    {
      tool: 'set_color_mode', description: 'Switch to dark blackboard', params: { mode: 'dark-blackboard' },
      expect: { mode: 'dark-blackboard' },
    },
    {
      tool: 'get_debug_state', description: 'Inspect debug metrics',
      expectContains: { activeConnections: 5, distillerQueueLength: 3 },
    },
    {
      tool: 'get_automerge_state', description: 'Dump raw Automerge document',
      expectContains: { doc: { whiteboard: { records: { count: 12 } } } },
    },
    {
      tool: 'get_distiller_queue', description: 'Inspect distiller job queue',
      expect: { queueLength: 3, queuedJobs: ['job-1', 'job-2', 'job-3'] },
    },
    {
      tool: 'get_lobby_metrics', description: 'Retrieve lobby performance metrics',
      expectContains: { activeConnections: 5 },
    },
  ],
});
