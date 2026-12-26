import type { Attachment, ChatModel } from "@/api/chat/models";

export interface PanelFile {
  name: string;
  code: string;
}

export interface SendInput {
  text: string;
  attachments?: Attachment[];
  editMessageId?: string;
  /** Documents picked with @ in the text. */
  mentionedIds?: string[];
  /** A passage of the open document the message is about, as Markdown. */
  selection?: string;
  /** Puts the text back in the box, when a used-up limit refused it. */
  onLimited?: () => void;
}

export interface ModelChoice {
  models: ChatModel[];
  selected: ChatModel | undefined;
  onPick: (id: string) => void;
}

/** The messages older than the ones loaded. */
export interface History {
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onLoad: () => void;
}
