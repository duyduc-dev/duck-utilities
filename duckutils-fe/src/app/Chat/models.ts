import type { ChatModel } from "@/api/chat/models";

export interface PanelFile {
  name: string;
  code: string;
}

export interface SendInput {
  text: string;
  file?: File;
  editMessageId?: string;
}

export interface ModelChoice {
  models: ChatModel[];
  selected: ChatModel | undefined;
  onPick: (id: string) => void;
}
