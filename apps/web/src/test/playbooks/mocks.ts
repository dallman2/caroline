export interface MockLobbyStore {
  records: Map<string, unknown>;
  shapes: Array<{ id: string; typeName: string; props: Record<string, unknown> }>;
  getAllRecords(): Array<{ id: string; typeName: string; props?: Record<string, unknown> }>;
  getRecord(id: string): { id: string; typeName: string; props?: Record<string, unknown>; meta?: Record<string, unknown> } | null;
  removeRecord(id: string): void;
}

export function createMockLobbyStore(): MockLobbyStore {
  const shapes: Array<{ id: string; typeName: string; props: Record<string, unknown> }> = [];

  return {
    records: new Map(),
    shapes,
    getAllRecords: () => {
      return shapes;
    },
    getRecord: (id: string) => {
      return shapes.find((s) => s.id === id) || null;
    },
    removeRecord: (id: string) => {
      const idx = shapes.findIndex((s) => s.id === id);
      if (idx >= 0) shapes.splice(idx, 1);
    },
  };
}

export interface MockEditor {
  shapes: Array<{ id: string; type: string; props: Record<string, unknown> }>;
  createShape: (opts: Record<string, unknown>) => void;
}

export function createMockEditor(): MockEditor {
  const shapes: Array<{ id: string; type: string; props: Record<string, unknown> }> = [];

  return {
    shapes,
    createShape: (opts: Record<string, unknown>) => {
      shapes.push({
        id: opts.id as string,
        type: opts.type as string,
        props: (opts.props as Record<string, unknown>) || {},
      });
    },
  };
}

export interface MockTranscriptionState {
  mode: string;
  language: string;
  muted: boolean;
  entries: Array<{ text: string; speaker: string; timestamp: number; isFinal: boolean }>;
}

export function createMockTranscription(): MockTranscriptionState {
  return {
    mode: 'per-mic',
    language: 'en',
    muted: false,
    entries: [
      { text: 'Hello world', speaker: 'user-1', timestamp: Date.now(), isFinal: true },
      { text: 'This is a test', speaker: 'user-2', timestamp: Date.now(), isFinal: true },
      { text: 'Interim speech...', speaker: 'user-1', timestamp: Date.now(), isFinal: false },
    ],
  };
}

export interface MockMuteState {
  muted: boolean;
  awaitingConsent: boolean;
  initiatorId: string;
  consentedUserIds: string[];
  pendingUserIds: string[];
}

export function createMockMuteState(): MockMuteState {
  return {
    muted: false,
    awaitingConsent: false,
    initiatorId: '',
    consentedUserIds: [],
    pendingUserIds: [],
  };
}

export interface MockLobbyService {
  lobbies: Array<{ id: string; name: string }>;
  createLobby(name: string): { id: string; name: string };
  deleteLobby(id: string): boolean;
}

export function createMockLobbyService(): MockLobbyService {
  return {
    lobbies: [],
    createLobby: (name: string) => {
      const id = `lobby-${Date.now()}`;
      return { id, name };
    },
    deleteLobby: () => {
      return true;
    },
  };
}

export interface MockDebugState {
  automergeDoc: Record<string, unknown>;
  queue: string[];
  lastSync: number;
  connections: number;
}

export function createMockDebugState(): MockDebugState {
  return {
    automergeDoc: { whiteboard: { records: { count: 12 } } },
    queue: ['job-1', 'job-2', 'job-3'],
    lastSync: Date.now(),
    connections: 5,
  };
}
