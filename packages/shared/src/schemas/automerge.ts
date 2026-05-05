/**
 * Shared Automerge document schema for the Caroline whiteboard.
 */
export interface WhiteboardDoc {
  /**
   * Map of record IDs to tldraw records (serialized as objects).
   */
  records: Record<string, unknown>;
  
  /**
   * Optional metadata about the document.
   */
  meta: {
    lobbyId: string;
    createdAt: string;
    updatedAt: string;
  };
}

/**
 * Root document schema for a Caroline Lobby.
 */
export interface LobbyDoc {
  whiteboard: WhiteboardDoc;
}
