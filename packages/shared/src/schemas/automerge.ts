/**
 * Shared Automerge document schema for the Caroline whiteboard.
 */
export interface WhiteboardDoc {
  /**
   * Map of record IDs to tldraw records (serialized as objects).
   */
  records: Record<string, any>;
  
  /**
   * Optional metadata about the document.
   */
  meta: {
    lobbyId: string;
    createdAt: string;
    updatedAt: string;
  };
}
