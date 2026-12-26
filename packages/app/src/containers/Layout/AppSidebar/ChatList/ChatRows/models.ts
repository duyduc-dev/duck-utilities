import type { ChatSummary } from "@/api/chat/models";
import type { ChatGroup } from "@/utilities/models";

/** One line of the list: a day's heading, a chat, or what stands after the last one loaded. */
export type Row =
  | {
      key: string;
      type: "heading";
      label: ChatGroup;
    }
  | { key: string; type: "chat"; chat: ChatSummary }
  | { key: string; type: "more" };
