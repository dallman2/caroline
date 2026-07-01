import { useEffect, useCallback } from 'react';
import { registerTool, unregisterTool } from '../lib/webmcp';
import { TOOL_DEFINITIONS } from '@caroline/shared';
import { captureCanvasRegion } from '../services/canvas/capture';
import { StorageService } from '../services/storage.service';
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
    participantId?: string;
    utteranceId?: string;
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
  lobbyName: string;
  participantCount: number;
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
    lobbyName,
    participantCount,
  } = options;

  const getToolsToRegister = useCallback((): WebMCPToolRegistration[] => {
    const tools: WebMCPToolRegistration[] = [];

    {
      const d = def('get_lobby_state');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        external: d.external,
        execute: () => ({
          id: lobbyId,
          name: lobbyName,
          participantCount,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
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
        external: d.external,
        execute: async (input: Record<string, unknown>) => {
          if (!editor) {
            return { success: false, message: 'Editor not available' };
          }
          const x = input.x as number;
          const y = input.y as number;
          const w = input.width as number;
          const h = input.height as number;

          try {
            const blob = await captureCanvasRegion(editor, { x, y, w, h });
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result as string);
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });

            const token = StorageService.getItem('caroline_token');
            const res = await fetch(`/api/v1/canvas/lobby/${lobbyId}/promote`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({ bounds: { x, y, w, h }, imageDataUrl: dataUrl }),
            });
            if (res.ok) {
              return { success: true, message: 'Region promotion submitted — shape will appear via sync' };
            }
            const errBody = await res.json().catch(() => ({}));
            return { success: false, message: `Promotion failed: ${(errBody as Record<string, unknown>).error || res.status}` };
          } catch (err) {
            return { success: false, message: `Promotion error: ${(err as Error).message}` };
          }
        },
      });
    }

    {
      const d = def('delete_shape');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        external: d.external,
        execute: async (input: Record<string, unknown>) => {
          const shapeId = input.shapeId as string;
          try {
            const token = StorageService.getItem('caroline_token');
            const res = await fetch(`/api/v1/tool-call/lobby/${lobbyId}/tool-call`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({ name: 'delete_shape', args: { shapeId } }),
            });
            if (res.ok) {
              return { success: true, message: `Shape ${shapeId} deletion submitted` };
            }
            const errBody = await res.json().catch(() => ({}));
            return { success: false, message: `Deletion submission failed: ${(errBody as Record<string, unknown>).error || res.status}` };
          } catch (err) {
            return { success: false, message: `Deletion submission error: ${(err as Error).message}` };
          }
        },
      });
    }

    {
      const d = def('get_transcript');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        external: d.external,
        execute: (input: Record<string, unknown>) => {
          const limit = (input.limit as number) || transcripts.length;
          const entries = transcripts.slice(-limit).map((t) => ({
            text: t.text,
            speaker: t.speaker || 'unknown',
            timestamp: typeof t.timestamp === 'string' ? new Date(t.timestamp).getTime() : (t.timestamp || Date.now()),
            isFinal: t.isFinal,
            participantId: t.participantId,
            utteranceId: t.utteranceId,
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
        external: d.external,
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
        external: d.external,
        execute: async (input: Record<string, unknown>) => {
          const url = input.url as string;
          const audio = new Audio(url);
          audio.loop = false;
          try {
            await Promise.race([
              audio.play(),
              new Promise((_, reject) => setTimeout(() => reject(new Error('Audio play timeout')), 5000))
            ]);
          } catch (e) {
            audio.remove();
            return { success: false, duration: 0, message: `Audio play failed: ${(e as Error).message}. Ensure Chrome is launched with --autoplay-policy=no-user-gesture-required` };
          }
          audio.onended = () => audio.remove();
          return { success: true, duration: audio.duration || 0, message: 'Audio playback started' };
        },
      });
    }

    {
      const d = def('get_video_state');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        external: d.external,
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
    lobbyName, participantCount,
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
