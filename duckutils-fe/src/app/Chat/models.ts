import type { Attachment, ChatModel } from "@/api/chat/models";

export interface PanelFile {
  name: string;
  code: string;
}

export interface SendInput {
  text: string;
  attachments?: Attachment[];
  editMessageId?: string;
}

export interface ModelChoice {
  models: ChatModel[];
  selected: ChatModel | undefined;
  onPick: (id: string) => void;
}
