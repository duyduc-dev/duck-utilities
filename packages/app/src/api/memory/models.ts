export interface MemorySettings {
  customInstructions: string;
  /** The assistant may look things up in past chats. */
  searchChats: boolean;
  /** It may save memory without being asked. */
  generateMemory: boolean;
  /** It may save health, beliefs and the like. */
  includeSensitive: boolean;
}

type MemoryCategory = "you" | "topic" | "area" | "person";

export const MEMORY_CATEGORIES: MemoryCategory[] = ["you", "topic", "area", "person"];

export interface DocumentInput {
  category: MemoryCategory;
  title: string;
  description: string;
  content: string;
}

export interface MemoryDocumentSummary {
  id: string;
  category: MemoryCategory;
  title: string;
  description: string;
  updatedAt: string;
}

export interface MemoryDocument extends MemoryDocumentSummary {
  content: string;
}

/** "import": the text is another assistant's memory of the user, taken as data only. */
export type EditMode = "edit" | "import";

export interface EditResult {
  changes: {
    action: "add" | "update" | "delete" | "rejected";
    id: string;
    title?: string | null;
    /** Why, for a rejected one. */
    reason?: string | null;
  }[];
}

/** A document as it was before a change or a deletion. */
export interface DocumentVersion extends DocumentInput {
  versionId: string;
  replacedAt: string;
}

export interface DeletedDocument {
  id: string;
  title: string;
  category: MemoryCategory;
  deletedAt: string;
}

/**
 * A change the assistant made, or wants to make, while writing a reply. With `pending` nothing is saved yet;
 * otherwise it is, and can be undone with `previous`. "rejected" says why nothing was saved.
 */
export interface MemoryChange {
  action: "add" | "update" | "delete" | "rejected";
  id: string;
  category?: MemoryCategory | null;
  title?: string | null;
  description?: string | null;
  content?: string | null;
  previous?: DocumentInput | null;
  pending?: boolean;
  reason?: string | null;
  /** For a pending one: what accepts or dismisses it. */
  suggestionId?: string | null;
}
