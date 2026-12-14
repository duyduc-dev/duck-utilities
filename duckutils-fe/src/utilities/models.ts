import type { ChatSummary } from "@/api/chat/models";

/** The day heading a chat is listed under. */
export type ChatGroup =
  "common:date.today" | "common:date.yesterday" | "common:date.previousWeek" | "common:date.older";

export interface ChatSection {
  label: ChatGroup;
  chats: ChatSummary[];
}
