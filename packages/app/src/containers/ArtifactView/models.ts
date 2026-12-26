/** Where the artifact is shown: beside the chat, or on its own page. */
export type ArtifactViewVariant = "panel" | "page";

/** Reading it, or changing it. */
export type ArtifactMode = "viewing" | "editing";

/** A change the assistant made to the open document, which can still be undone. */
export interface AssistantEdit {
  artifactId: string;
  /** The version the assistant started from: what Undo puts back. */
  versionBefore: number;
  /** The version it wrote: Undo is only offered while the document is still at it. */
  versionAfter: number;
}
