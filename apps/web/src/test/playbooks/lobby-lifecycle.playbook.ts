import { definePlaybook, td } from './playbook-runner';

const lobbies: Array<{ id: string; name: string }> = [];

definePlaybook({
  name: 'Lobby Lifecycle',
  description: 'Create, join, query state, query panel layout, and delete a lobby through its full lifecycle',
  tools: [
    {
      name: 'create_lobby',
      description: td('create_lobby').description,
      inputSchema: td('create_lobby').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const name = (input.name as string) || 'Untitled';
        const id = `lobby-${Date.now()}`;
        lobbies.push({ id, name });
        return { id, name, participantCount: 1, muted: false };
      },
    },
    {
      name: 'join_lobby',
      description: td('join_lobby').description,
      inputSchema: td('join_lobby').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const lobbyId = input.lobbyId as string;
        const lobby = lobbies.find((l) => l.id === lobbyId);
        if (!lobby) throw new Error(`Lobby ${lobbyId} not found`);
        return { id: lobby.id, name: lobby.name, participantCount: 2, muted: false };
      },
    },
    {
      name: 'get_lobby_state',
      description: td('get_lobby_state').description,
      inputSchema: td('get_lobby_state').inputSchema,
      execute: () => {
        const lobby = lobbies[lobbies.length - 1];
        if (!lobby) return { id: '', name: '', participantCount: 0, muted: false };
        return { id: lobby.id, name: lobby.name, participantCount: 1, muted: false };
      },
    },
    {
      name: 'get_panel_state',
      description: td('get_panel_state').description,
      inputSchema: td('get_panel_state').inputSchema,
      execute: () => ({
        panels: [
          { title: 'Participants (1)', dockSide: 'left', collapsed: false, visible: true },
          { title: 'Transcript', dockSide: 'right', collapsed: false, visible: true },
        ],
      }),
    },
    {
      name: 'delete_lobby',
      description: td('delete_lobby').description,
      inputSchema: td('delete_lobby').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const lobbyId = input.lobbyId as string;
        const idx = lobbies.findIndex((l) => l.id === lobbyId);
        if (idx >= 0) {
          lobbies.splice(idx, 1);
          return { success: true, message: `Lobby ${lobbyId} deleted` };
        }
        return { success: false, message: 'Lobby not found' };
      },
    },
  ],
  steps: [
    {
      tool: 'create_lobby',
      description: 'Create a new whiteboard',
      params: { name: 'Test Whiteboard' },
      expectContains: { name: 'Test Whiteboard', participantCount: 1 },
    },
    {
      tool: 'get_lobby_state',
      description: 'Query lobby state after creation',
      expectContains: { name: 'Test Whiteboard', muted: false },
    },
    {
      tool: 'get_panel_state',
      description: 'Query floating panel dock state',
      expectContains: { panels: [{ title: 'Participants (1)', dockSide: 'left' }, { title: 'Transcript', dockSide: 'right' }] },
    },
    {
      tool: 'join_lobby',
      description: 'Join the newly created lobby',
      params: () => ({ lobbyId: lobbies[0]?.id || 'missing' }),
    },
    {
      tool: 'delete_lobby',
      description: 'Delete the lobby',
      params: () => ({ lobbyId: lobbies[0]?.id || 'missing' }),
      expectContains: { success: true },
    },
    {
      tool: 'get_lobby_state',
      description: 'Lobby state should be empty after deletion',
      expect: { id: '', name: '', participantCount: 0, muted: false },
    },
  ],
});
