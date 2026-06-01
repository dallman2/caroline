/**
 * Shared Automerge document schema for the Caroline whiteboard.
 */

export interface ShapeRecord {
  id: string;
  typeName?: string;
  type?: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  rotation?: number;
  index?: string;
  parentId?: string;
  isLocked?: boolean;
  opacity?: number;
  meta?: { note?: string };
  props?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface WhiteboardDoc {
  /**
   * Map of record IDs to tldraw shape records.
   */
  records: Record<string, ShapeRecord>;

  /**
   * Optional metadata about the document.
   */
  meta: {
    lobbyId: string;
    createdAt: string;
    updatedAt: string;
  };
}

export interface LobbySummary {
  id: string;
  name?: string;
  creatorId?: string;
  createdAt: string;
  updatedAt?: string;
}

/**
 * Root document schema for a Caroline Lobby.
 */
export interface LobbyDoc {
  whiteboard: WhiteboardDoc;
}
