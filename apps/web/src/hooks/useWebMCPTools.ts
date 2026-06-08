import { useEffect, useCallback } from 'react';
import { registerTool, unregisterTool } from '../lib/webmcp';
import { TOOL_DEFINITIONS } from '@caroline/shared';
import { promoteCanvasRegion } from '../services/canvas/promote';
import type { WebMCPToolRegistration, ToolDefinition } from '@caroline/shared';
import type { Editor } from 'tldraw';

interface WebMCPToolsOptions {
  lobbyId: string;
  store: unknown;
  muteStatus: {
    muted: boolean;
    awaitingConsent: boolean;
    initiatorId: string;
    consentedUserIds: string[];
    pendingUserIds: string[];
  };
  isAudioMuted: boolean;
  transcripts: Array<{
    text: string;
    isFinal: boolean;
    speaker?: string;
    timestamp?: string | number;
  }>;
  onToggleMute: () => void;
  onInitiateGlobalMute: () => Promise<unknown>;
  onRequestUnmute: () => Promise<unknown>;
  onConsent: () => Promise<unknown>;
  onSetMode: (mode: string) => void;
  onSetLanguage: (lang: string) => void;
  onSetColorMode: (mode: string) => void;
  onToggleSnip: () => boolean;
  onToggleVideo: () => boolean;
  panelStates: () => Array<{ title: string; dockSide: string | null; collapsed: boolean; visible: boolean }>;
  distillerActions: () => Array<{ id: string; type: string; description: string; timestamp: number; patchId: string }>;
  editor: Editor | null;
  automergeState: () => Record<string, unknown>;
  distillerQueue: () => Array<string>;
  lobbyMetrics: () => { connections: number; lastSync: number };
  isDebug: boolean;
  videoState: () => {
    localCameraActive: boolean;
    remotePeers: Array<{ userId: string; hasVideoTrack: boolean }>;
  };
}

function def(name: string): ToolDefinition {
  const d = TOOL_DEFINITIONS[name];
  if (!d) throw new Error(`Tool definition not found: ${name}`);
  return d;
}

export function useWebMCPTools(options: WebMCPToolsOptions) {
  const {
    lobbyId,
    store,
    muteStatus,
    isAudioMuted,
    transcripts,
    onToggleMute,
    onInitiateGlobalMute,
    onRequestUnmute,
    onConsent,
    onSetMode,
    onSetLanguage,
    onSetColorMode,
    onToggleSnip,
    onToggleVideo,
    panelStates,
    distillerActions,
    editor,
    automergeState,
    distillerQueue,
    lobbyMetrics,
    isDebug,
    videoState,
  } = options;

  const getToolsToRegister = useCallback((): WebMCPToolRegistration[] => {
    const tools: WebMCPToolRegistration[] = [];

    {
      const d = def('get_lobby_state');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: () => ({
          id: lobbyId,
          name: '',
          participantCount: 0,
          muted: muteStatus.muted,
        }),
      });
    }

    {
      const d = def('get_panel_state');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: () => ({
          panels: panelStates(),
        }),
      });
    }

    {
      const d = def('toggle_mute');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: () => {
          onToggleMute();
          return { muted: !isAudioMuted };
        },
      });
    }

    {
      const d = def('global_mute');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: async () => {
          await onInitiateGlobalMute();
          return { success: true, message: 'Global mute initiated' };
        },
      });
    }

    {
      const d = def('request_unmute');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: async () => {
          await onRequestUnmute();
          return { success: true, message: 'Unmute requested' };
        },
      });
    }

    {
      const d = def('consent_mute');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: async () => {
          await onConsent();
          return { success: true, message: 'Consent registered' };
        },
      });
    }

    {
      const d = def('set_transcription_mode');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: (input: Record<string, unknown>) => {
          const mode = input.mode as string;
          onSetMode(mode);
          return { mode };
        },
      });
    }

    {
      const d = def('set_transcription_language');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: (input: Record<string, unknown>) => {
          const lang = input.language as string;
          onSetLanguage(lang);
          return { language: lang };
        },
      });
    }

    {
      const d = def('set_color_mode');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: (input: Record<string, unknown>) => {
          const mode = input.mode as string;
          onSetColorMode(mode);
          return { mode };
        },
      });
    }

    {
      const d = def('toggle_snip_mode');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: () => {
          const active = onToggleSnip();
          return { active };
        },
      });
    }

    {
      const d = def('toggle_video');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: () => {
          const active = onToggleVideo();
          return { active };
        },
      });
    }

    {
      const d = def('get_canvas_shapes');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: () => {
          const tldrawStore = store as {
            allRecords?: () => Iterable<{ id: string; typeName: string; props?: Record<string, unknown> }>;
            getRecord?: (id: string) => { id: string; typeName: string; props?: Record<string, unknown>; meta?: Record<string, unknown> } | null;
          };
          // tldraw v3.15.x uses allRecords() (iterator), not getAllRecords()
          if (tldrawStore.allRecords) {
            const records = Array.from(tldrawStore.allRecords());
            const shapes = records
              .filter((r) => r.typeName === 'shape')
              .map((r) => {
                const props = (r.props || {}) as Record<string, unknown>;
                let text: string | undefined;
                if (typeof props.text === 'string') {
                  text = props.text;
                } else if (props.richText) {
                  const rt = props.richText as Record<string, unknown>;
                  const content = rt.content as Array<Record<string, unknown>> | undefined;
                  const paragraph = content?.[0];
                  const paragraphContent = paragraph?.content as Array<Record<string, unknown>> | undefined;
                  const firstText = paragraphContent?.[0];
                  if (typeof firstText?.text === 'string') {
                    text = firstText.text;
                  }
                }
                return {
                  id: r.id,
                  type: r.typeName,
                  props: r.props || {},
                  ...(text ? { text } : {}),
                };
              });
            return { shapes };
          }
          return { shapes: [] };
        },
      });
    }

    {
      const d = def('get_shape_detail');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: (input: Record<string, unknown>) => {
          const shapeId = input.shapeId as string;
          const tldrawStore = store as {
            getRecord?: (id: string) => { id: string; typeName: string; props?: Record<string, unknown>; meta?: Record<string, unknown> } | null;
          };
          if (tldrawStore.getRecord) {
            const record = tldrawStore.getRecord(shapeId);
            if (record) {
              return {
                id: record.id,
                type: record.typeName,
                props: record.props || {},
                meta: record.meta || {},
              };
            }
          }
          return { id: shapeId, type: 'unknown', props: {}, meta: {} };
        },
      });
    }

    {
      const d = def('promote_region');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: async (input: Record<string, unknown>) => {
          if (!editor) {
            return { id: '', type: 'unknown', props: {}, meta: {} };
          }
          const x = input.x as number;
          const y = input.y as number;
          const w = input.width as number;
          const h = input.height as number;
          const shapeId = await promoteCanvasRegion(editor, { x, y, w, h });
          return { id: shapeId, type: 'image', props: { x, y, w, h }, meta: { promoted: true } };
        },
      });
    }

    {
      const d = def('delete_shape');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: (input: Record<string, unknown>) => {
          const shapeId = input.shapeId as string;
          const tldrawStore = store as {
            removeRecord?: (id: string) => void;
          };
          if (tldrawStore.removeRecord) {
            tldrawStore.removeRecord(shapeId);
            return { success: true, message: `Shape ${shapeId} deleted` };
          }
          return { success: false, message: 'Store does not support deletion' };
        },
      });
    }

    {
      const d = def('get_transcript');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: (input: Record<string, unknown>) => {
          const limit = (input.limit as number) || transcripts.length;
          const entries = transcripts.slice(-limit).map((t) => ({
            text: t.text,
            speaker: t.speaker || 'unknown',
            timestamp: typeof t.timestamp === 'string' ? new Date(t.timestamp).getTime() : (t.timestamp || Date.now()),
            isFinal: t.isFinal,
          }));
          return { entries };
        },
      });
    }

    {
      const d = def('get_caroline_actions');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: (input: Record<string, unknown>) => {
          const actions = distillerActions();
          const limit = (input.limit as number) || actions.length;
          return { actions: actions.slice(-limit) };
        },
      });
    }

    {
      const d = def('play_test_audio');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: async (input: Record<string, unknown>) => {
          const url = input.url as string;
          const audioCtx = new AudioContext();
          const response = await fetch(url);
          if (!response.ok) {
            audioCtx.close();
            return { success: false, duration: 0, message: `Failed to fetch audio: HTTP ${response.status}` };
          }
          const arrayBuffer = await response.arrayBuffer();
          let audioBuffer: AudioBuffer;
          try {
            audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
          } catch {
            audioCtx.close();
            return { success: false, duration: 0, message: 'Failed to decode audio — file may not be a valid WAV' };
          }
          await audioCtx.resume();
          const source = audioCtx.createBufferSource();
          source.buffer = audioBuffer;
          source.loop = false;
          source.connect(audioCtx.destination);
          source.onended = () => {
            audioCtx.close();
          };
          source.start();
          return { success: true, duration: audioBuffer.duration, message: 'Audio playback started' };
        },
      });
    }

    {
      const d = def('get_video_state');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        execute: () => {
          const state = videoState();
          return {
            localCameraActive: state.localCameraActive,
            remotePeers: state.remotePeers,
          };
        },
      });
    }

    if (isDebug) {
      {
        const d = def('get_automerge_state');
        tools.push({
          name: d.name,
          description: d.description,
          inputSchema: d.inputSchema,
          execute: () => ({
            doc: automergeState(),
          }),
        });
      }

      {
        const d = def('get_distiller_queue');
        tools.push({
          name: d.name,
          description: d.description,
          inputSchema: d.inputSchema,
          execute: () => ({
            queueLength: distillerQueue().length,
            queuedJobs: distillerQueue(),
          }),
        });
      }

      {
        const d = def('get_lobby_metrics');
        tools.push({
          name: d.name,
          description: d.description,
          inputSchema: d.inputSchema,
          execute: () => {
            const metrics = lobbyMetrics();
            return {
              automergeDocSize: 0,
              distillerQueueLength: 0,
              activeConnections: metrics.connections,
              lastSyncTimestamp: metrics.lastSync,
            };
          },
        });
      }

      {
        const d = def('get_debug_state');
        tools.push({
          name: d.name,
          description: d.description,
          inputSchema: d.inputSchema,
          execute: () => {
            const metrics = lobbyMetrics();
            return {
              automergeDocSize: 0,
              distillerQueueLength: distillerQueue().length,
              activeConnections: metrics.connections,
              lastSyncTimestamp: metrics.lastSync,
            };
          },
        });
      }
    }

    return tools;
  }, [
    lobbyId, store, muteStatus, isAudioMuted, transcripts,
    onToggleMute, onInitiateGlobalMute, onRequestUnmute, onConsent,
    onSetMode, onSetLanguage, onSetColorMode, onToggleSnip, onToggleVideo,
    panelStates, distillerActions,
    editor, automergeState, distillerQueue, lobbyMetrics, isDebug, videoState,
  ]);

  useEffect(() => {
    const toolRegistrations = getToolsToRegister();
    const toolNames: string[] = [];

    toolRegistrations.forEach((reg) => {
      registerTool(reg);
      toolNames.push(reg.name);
    });

    return () => {
      toolNames.forEach((name) => unregisterTool(name));
    };
  }, [getToolsToRegister]);
}
