import type { ModelContextClient } from '@mcp-b/webmcp-types';

export type {
  ToolDescriptor,
  ToolAnnotations,
  ModelContextClient,
} from '@mcp-b/webmcp-types';

export interface WebMCPTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  external?: boolean;
  execute(input: Record<string, unknown>, client?: ModelContextClient): Promise<unknown> | unknown;
}

export interface WebMCPToolRegistration {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  external?: boolean;
  execute(input: Record<string, unknown>, client?: ModelContextClient): Promise<unknown> | unknown;
}

export type ToolExternalFlag = 'external' | 'internal';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  external: boolean;
}

const lobbyStateOutputSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    participantCount: { type: 'number' },
    muted: { type: 'boolean' },
  },
};

const canvasShapesOutputSchema = {
  type: 'object',
  properties: {
    shapes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string' },
          props: { type: 'object' },
        },
      },
    },
  },
};

const shapeDetailOutputSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    type: { type: 'string' },
    props: { type: 'object' },
    meta: { type: 'object' },
  },
};

const transcriptOutputSchema = {
  type: 'object',
  properties: {
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          speaker: { type: 'string' },
          timestamp: { type: 'number' },
          isFinal: { type: 'boolean' },
        },
      },
    },
  },
};

const carolineActionsOutputSchema = {
  type: 'object',
  properties: {
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string' },
          description: { type: 'string' },
          timestamp: { type: 'number' },
          patchId: { type: 'string' },
        },
      },
    },
  },
};

const debugStateOutputSchema = {
  type: 'object',
  properties: {
    automergeDocSize: { type: 'number' },
    distillerQueueLength: { type: 'number' },
    activeConnections: { type: 'number' },
    lastSyncTimestamp: { type: 'number' },
  },
};

const panelStateOutputSchema = {
  type: 'object',
  properties: {
    panels: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          dockSide: { type: 'string', enum: ['left', 'right', null] },
          collapsed: { type: 'boolean' },
          visible: { type: 'boolean' },
        },
      },
    },
  },
};

const videoToggleOutputSchema = {
  type: 'object',
  properties: {
    active: { type: 'boolean' },
  },
};

const devicesConfigOutputSchema = {
  type: 'object',
  properties: {
    audio: { type: 'string' },
    video: { type: 'string' },
  },
};

const successOutputSchema = {
  type: 'object',
  properties: {
    success: { type: 'boolean' },
    message: { type: 'string' },
  },
};

export const TOOL_DEFINITIONS: Record<string, ToolDefinition> = {
  get_lobby_state: {
    name: 'get_lobby_state',
    description: 'Query the current lobby state including participant count and mute status',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: lobbyStateOutputSchema,
    external: true,
  },

  get_panel_state: {
    name: 'get_panel_state',
    description: 'Query the current dock state and visibility of all floating panels',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: panelStateOutputSchema,
    external: true,
  },

  create_lobby: {
    name: 'create_lobby',
    description: 'Create a new whiteboard lobby with the given name',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Whiteboard name' },
      },
      required: ['name'],
    },
    outputSchema: lobbyStateOutputSchema,
    external: true,
  },

  join_lobby: {
    name: 'join_lobby',
    description: 'Join an existing lobby by ID',
    inputSchema: {
      type: 'object',
      properties: {
        lobbyId: { type: 'string', description: 'Lobby ID to join' },
      },
      required: ['lobbyId'],
    },
    outputSchema: lobbyStateOutputSchema,
    external: true,
  },

  toggle_mute: {
    name: 'toggle_mute',
    description: 'Toggle the local audio mute state',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: {
      type: 'object',
      properties: {
        muted: { type: 'boolean' },
      },
    },
    external: true,
  },

  global_mute: {
    name: 'global_mute',
    description: 'Initiate a global mute for the lobby (pause transcription for all)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: successOutputSchema,
    external: true,
  },

  consent_mute: {
    name: 'consent_mute',
    description: 'Consent to resume after a global mute was requested',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: successOutputSchema,
    external: true,
  },

  get_canvas_shapes: {
    name: 'get_canvas_shapes',
    description: 'List all shapes currently on the whiteboard canvas',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: canvasShapesOutputSchema,
    external: true,
  },

  get_shape_detail: {
    name: 'get_shape_detail',
    description: 'Get detailed information about a specific shape by ID',
    inputSchema: {
      type: 'object',
      properties: {
        shapeId: { type: 'string', description: 'The shape ID to query' },
      },
      required: ['shapeId'],
    },
    outputSchema: shapeDetailOutputSchema,
    external: true,
  },

  promote_region: {
    name: 'promote_region',
    description: 'Promote a canvas region (bounding box) into a formalized data node',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number', description: 'X coordinate of the region' },
        y: { type: 'number', description: 'Y coordinate of the region' },
        width: { type: 'number', description: 'Width of the region' },
        height: { type: 'number', description: 'Height of the region' },
        name: { type: 'string', description: 'Optional name for the promoted node' },
      },
      required: ['x', 'y', 'width', 'height'],
    },
    outputSchema: shapeDetailOutputSchema,
    external: true,
  },

  delete_shape: {
    name: 'delete_shape',
    description: 'Delete a shape from the canvas by ID',
    inputSchema: {
      type: 'object',
      properties: {
        shapeId: { type: 'string', description: 'The shape ID to delete' },
      },
      required: ['shapeId'],
    },
    outputSchema: successOutputSchema,
    external: true,
  },

  get_transcript: {
    name: 'get_transcript',
    description: 'Read the current transcript entries with speaker attribution and timestamps',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Maximum number of entries to return' },
      },
    },
    outputSchema: transcriptOutputSchema,
    external: true,
  },

  get_caroline_actions: {
    name: 'get_caroline_actions',
    description: 'List all distiller actions that have been applied to the canvas',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Maximum number of actions to return' },
      },
    },
    outputSchema: carolineActionsOutputSchema,
    external: true,
  },

  request_unmute: {
    name: 'request_unmute',
    description: 'Request the initiator to lift a global mute',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: successOutputSchema,
    external: true,
  },

  set_transcription_mode: {
    name: 'set_transcription_mode',
    description: 'Set the transcription diarization mode',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['per-mic', 'shared-mic'], description: 'Diarization mode' },
      },
      required: ['mode'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string' },
      },
    },
    external: true,
  },

  set_transcription_language: {
    name: 'set_transcription_language',
    description: 'Set the speech recognition language',
    inputSchema: {
      type: 'object',
      properties: {
        language: { type: 'string', description: 'ISO 639-1 language code (en, es, fr, de, it, pt, nl, ja, ko, zh)' },
      },
      required: ['language'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        language: { type: 'string' },
      },
    },
    external: true,
  },

  set_color_mode: {
    name: 'set_color_mode',
    description: 'Set the application color theme',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['dark-whiteboard', 'light-whiteboard', 'dark-blackboard', 'light-blackboard'], description: 'Color mode' },
      },
      required: ['mode'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string' },
      },
    },
    external: true,
  },

  configure_devices: {
    name: 'configure_devices',
    description: 'Select audio and video input devices for the facility',
    inputSchema: {
      type: 'object',
      properties: {
        audio_device: { type: 'string', description: 'Audio input device ID' },
        video_device: { type: 'string', description: 'Video input device ID' },
      },
    },
    outputSchema: devicesConfigOutputSchema,
    external: true,
  },

  terminate_session: {
    name: 'terminate_session',
    description: 'Log out and terminate the current session',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: successOutputSchema,
    external: true,
  },

  delete_lobby: {
    name: 'delete_lobby',
    description: 'Delete a lobby by ID',
    inputSchema: {
      type: 'object',
      properties: {
        lobbyId: { type: 'string', description: 'Lobby ID to delete' },
      },
      required: ['lobbyId'],
    },
    outputSchema: successOutputSchema,
    external: true,
  },

  toggle_snip_mode: {
    name: 'toggle_snip_mode',
    description: 'Toggle the canvas snipping overlay on or off',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: {
      type: 'object',
      properties: {
        active: { type: 'boolean' },
      },
    },
    external: true,
  },

  toggle_video: {
    name: 'toggle_video',
    description: 'Toggle the video camera on or off',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: videoToggleOutputSchema,
    external: true,
  },

  play_test_audio: {
    name: 'play_test_audio',
    description: 'Play a test audio file (WAV) through the browser AudioContext for pipeline validation',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to the WAV audio file to play' },
      },
      required: ['url'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        duration: { type: 'number' },
        message: { type: 'string' },
      },
    },
    external: true,
  },

  capture_audio: {
    name: 'capture_audio',
    description: 'Capture audio from a WAV file through the WebRTC microphone pipeline for transcription. Routes audio through AudioContext → MediaStreamDestination → WebRTC audio producer. Plays exactly once, then restores the original microphone.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to the WAV audio file to capture through the mic pipeline' },
      },
      required: ['url'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        duration: { type: 'number' },
        message: { type: 'string' },
      },
    },
    external: true,
  },

  get_video_state: {
    name: 'get_video_state',
    description: 'Query video pipeline state: local camera status and remote peer video tracks',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: {
      type: 'object',
      properties: {
        localCameraActive: { type: 'boolean' },
        remotePeers: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              userId: { type: 'string' },
              hasVideoTrack: { type: 'boolean' },
            },
          },
        },
      },
    },
    external: true,
  },

  get_debug_state: {
    name: 'get_debug_state',
    description: 'Inspect internal state for debugging: Automerge doc size, distiller queue, connections',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: debugStateOutputSchema,
    external: false,
  },

  get_automerge_state: {
    name: 'get_automerge_state',
    description: 'Dump the raw Automerge document state for debugging',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: {
      type: 'object',
      properties: {
        doc: { type: 'object' },
      },
    },
    external: false,
  },

  get_distiller_queue: {
    name: 'get_distiller_queue',
    description: 'Inspect the distiller job queue for debugging',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: {
      type: 'object',
      properties: {
        queueLength: { type: 'number' },
        queuedJobs: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    },
    external: false,
  },

  get_lobby_metrics: {
    name: 'get_lobby_metrics',
    description: 'Retrieve lobby-level performance metrics for debugging',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    outputSchema: debugStateOutputSchema,
    external: false,
  },
};

export function getToolDefinition(name: string): ToolDefinition | undefined {
  return TOOL_DEFINITIONS[name];
}

export function getExternalTools(): ToolDefinition[] {
  return Object.values(TOOL_DEFINITIONS).filter((t) => t.external);
}

export function getInternalTools(): ToolDefinition[] {
  return Object.values(TOOL_DEFINITIONS).filter((t) => !t.external);
}
