import type { DragEvent } from "react";
import type { Mention } from "./models";

/** The "@" being typed before the caret: at the start of a word, followed by the letters typed so far. */
export function findMentionTrigger(text: string, caret: number) {
  const match = /(^|\s)@([^\s@]*)$/.exec(text.slice(0, caret));
  return match ? { start: caret - match[2].length - 1, query: match[2] } : null;
}

/** `text` with the document's name in place of what was typed; `position` is just after the name. */
export function insertMention(text: string, start: number, caret: number, title: string) {
  const inserted = `@${title} `;
  return {
    text: text.slice(0, start) + inserted + text.slice(caret),
    position: start + inserted.length,
  };
}

/** The documents still named in the text; undefined when there is none. */
export function mentionedIdsIn(text: string, mentions: Mention[]) {
  const ids = mentions.filter(({ title }) => text.includes(`@${title}`)).map(({ id }) => id);
  return ids.length > 0 ? ids : undefined;
}

export const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");
