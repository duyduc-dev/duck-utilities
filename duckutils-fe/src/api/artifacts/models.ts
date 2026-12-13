/** Only documents can be made so far; the others are named so the types do not change later. */
export type ArtifactType = "doc" | "sheet" | "slides" | "design" | "code";

export type DocumentFont = "app" | "times" | "arial" | "courier";

/** How a document is set; margins are in millimetres, the size in points. */
export interface PageSettings {
  fontFamily: DocumentFont;
  fontSize: number;
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  /** "auto" is for the screen only: the PDF is always A4. */
  pageWidth: "a4" | "auto";
  justify: boolean;
  indent: boolean;
}

export type ArtifactAction = "created" | "updated";

/** An artifact a reply made or changed: the card in the reply. `version` is the one the reply wrote. */
export interface ArtifactRef {
  id: string;
  type: ArtifactType;
  title: string;
  version: number;
  action: ArtifactAction;
  /** The version the reply started from, which Undo goes back to; null when the reply made the artifact. */
  versionBefore?: number | null;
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
  /** Null, or left out, is the default setup. */
  pageSettings?: PageSettings | null;
}

/** A save from the editor; `expectedVersion` is the version it last read. */
export interface SaveArtifactRequest {
  contentText: string;
  contentJson: unknown[];
  expectedVersion: number;
}

/** Puts an earlier version back as a new one; `expectedVersion` is the version on screen now. */
export interface RestoreArtifactRequest {
  version: number;
  expectedVersion: number;
}

/** The artifact the user has open when sending a message; the assistant is told the message is about it. */
export interface ArtifactContext {
  /** The document open beside the chat. */
  artifactId?: string;
  /** A passage selected in it, if any. */
  selection?: string;
  /** Documents picked with @ in the message. */
  mentionedIds?: string[];
}

/** An artifact in the library: no content, only the start of its text for the card. */
export interface ArtifactSummary {
  id: string;
  type: ArtifactType;
  title: string;
  version: number;
  pinned: boolean;
  updatedAt: string;
  /** When it was last opened; null if never. */
  lastOpenedAt: string | null;
  /** The first characters of the Markdown; empty for a blank document. */
  preview: string;
  /** How many chats use it. */
  conversationCount: number;
}

export interface CreateArtifactRequest {
  type: ArtifactType;
  title: string;
  contentText?: string;
}

/** A field left out stays as it is. Changing these does not change `version`. */
export interface UpdateArtifactRequest {
  title?: string;
  pinned?: boolean;
}

/** A chat that uses an artifact. */
export interface ArtifactChat {
  id: string;
  title: string;
  linkedAt: string;
}

/** One kept version in the history. Not every save is kept, so version numbers have gaps. */
export interface ArtifactVersion {
  version: number;
  author: "user" | "assistant";
  createdAt: string;
  /** For the assistant's versions: the chat it came from; null when that chat was deleted. */
  conversationId: string | null;
  conversationTitle: string | null;
}

/** An image uploaded into a document. The document refers to it as `asset:{id}`. */
export interface ArtifactAsset {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}
