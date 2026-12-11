/**
 * An open editor of a document, so the rest of the screen can reach it: the chat saves what is typed before it
 * sends a message, and tells the editor when the assistant changed the document.
 */
export interface ArtifactSession {
  /** Hands over what is typed and waits until it is saved. False when it could not be saved. */
  flush: () => Promise<boolean>;
  /** The assistant changed the document. */
  onAssistantEdit: () => void;
}

const sessions = new Map<string, ArtifactSession>();

/** Registers the editor of a document; the returned function removes it. */
export function registerArtifactSession(id: string, session: ArtifactSession): () => void {
  sessions.set(id, session);
  return () => {
    if (sessions.get(id) === session) sessions.delete(id);
  };
}

/** True when nothing is open for the document, or everything typed is saved. */
export function flushArtifact(id: string): Promise<boolean> {
  return sessions.get(id)?.flush() ?? Promise.resolve(true);
}

export function notifyAssistantEdit(id: string): void {
  sessions.get(id)?.onAssistantEdit();
}
