/** Only documents can be made so far; the others are named so the types do not change later. */
export type ArtifactType = "doc" | "sheet" | "slides" | "design" | "code";

export type ArtifactAction = "created" | "updated";

/** An artifact a reply made or changed: the card in the reply. `version` is the one the reply wrote. */
export interface ArtifactRef {
  id: string;
  type: ArtifactType;
  title: string;
  version: number;
  action: ArtifactAction;
}

/**
 * One artifact with its content. `contentText` is Markdown for a document. `contentJson` is the editor's own
 * form of it and is only good when `jsonVersion` equals `version`: otherwise the text changed since (the assistant
 * edited it) and the editor starts from the text.
 */
export interface Artifact {
  id: string;
  type: ArtifactType;
  title: string;
  contentText: string;
  contentJson: unknown[] | null;
  jsonVersion: number | null;
  version: number;
  pinned: boolean;
  /** The chat that made it, for "Show chat"; null when that chat was deleted. */
  originConversationId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A save from the editor; `expectedVersion` is the version it last read. */
export interface SaveArtifactRequest {
  contentText: string;
  contentJson: unknown[];
  expectedVersion: number;
}
