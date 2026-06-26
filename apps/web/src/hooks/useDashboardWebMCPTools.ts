import { useEffect, useCallback } from 'react';
import { registerTool, unregisterTool } from '../lib/webmcp';
import { TOOL_DEFINITIONS } from '@caroline/shared';
import type { WebMCPToolRegistration, ToolDefinition } from '@caroline/shared';

interface DashboardWebMCPToolsOptions {
  navigate: (to: string, options?: { state?: unknown }) => void;
  logout: () => void;
  createLobby: (name: string) => Promise<{ id: string } | null>;
  deleteLobby: (id: string) => Promise<boolean>;
  joinLobby: (id: string) => Promise<boolean>;
}

function def(name: string): ToolDefinition {
  const d = TOOL_DEFINITIONS[name];
  if (!d) throw new Error(`Tool definition not found: ${name}`);
  return d;
}

export function useDashboardWebMCPTools(options: DashboardWebMCPToolsOptions) {
  const { navigate, logout, createLobby, deleteLobby, joinLobby } = options;

  const getToolsToRegister = useCallback((): WebMCPToolRegistration[] => {
    const tools: WebMCPToolRegistration[] = [];

    {
      const d = def('join_lobby');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        external: d.external,
        execute: async (input: Record<string, unknown>) => {
          const lobbyId = input.lobbyId as string;
          await joinLobby(lobbyId);
          navigate(`/lobby/${lobbyId}`);
          return { id: lobbyId, name: '', participantCount: 0, muted: false };
        },
      });
    }

    {
      const d = def('create_lobby');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        external: d.external,
        execute: async (input: Record<string, unknown>) => {
          const name = (input.name as string) || 'My Whiteboard';
          const result = await createLobby(name);
          if (result) {
            navigate(`/lobby/${result.id}`, { state: { name } });
            return { id: result.id, name, participantCount: 1, muted: false };
          }
          return { id: '', name: '', participantCount: 0, muted: false };
        },
      });
    }

    {
      const d = def('terminate_session');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        external: d.external,
        execute: () => {
          logout();
          navigate('/login');
          return { success: true, message: 'Session terminated' };
        },
      });
    }

    {
      const d = def('delete_lobby');
      tools.push({
        name: d.name,
        description: d.description,
        inputSchema: d.inputSchema,
        external: d.external,
        execute: async (input: Record<string, unknown>) => {
          const lobbyId = input.lobbyId as string;
          const result = await deleteLobby(lobbyId);
          return { success: result, message: result ? `Lobby ${lobbyId} deleted` : 'Deletion failed' };
        },
      });
    }

    return tools;
  }, [navigate, logout, createLobby, deleteLobby]);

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
