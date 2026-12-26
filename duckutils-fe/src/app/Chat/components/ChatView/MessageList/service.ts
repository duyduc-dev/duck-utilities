import { defaultRangeExtractor, type Range } from "@tanstack/react-virtual";
import type { ChatMessage } from "@/api/chat/models";
import { isPicture } from "@/utilities/attachments";
import { isWriting } from "@/utilities/chat";

/** Whether a message, once shown, has something that would be lost or reload if it were taken down. */
export const holdsState = (message: ChatMessage) =>
  message.content.includes("html-widget") ||
  message.attachments.some(isPicture);

/** The rows to render: those in view, and those that must stay mounted out of it. */
export function buildRangeExtractor(messages: ChatMessage[], kept: ReadonlySet<string>) {
  return (range: Range) => {
    const rows = new Set(defaultRangeExtractor(range));
    messages.forEach((message, index) => {
      const last = index === messages.length - 1;
      if (last || isWriting(message) || kept.has(message.id)) rows.add(index);
    });
    return [...rows].sort((a, b) => a - b);
  };
}
