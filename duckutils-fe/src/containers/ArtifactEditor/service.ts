import { MarkdownPlugin } from "@platejs/markdown";
import { KEYS, NodeApi, type Value } from "platejs";
import type { PlateEditor } from "platejs/react";
import type { EditorDocument, EditorSource, OutlineItem } from "./models";

/** Wait after the last keystroke before the document is handed over to be saved. */
export const SAVE_DELAY_MS = 1000;

const HEADING_LEVELS: Record<string, OutlineItem["level"]> = {
  [KEYS.h1]: 1,
  [KEYS.h2]: 2,
  [KEYS.h3]: 3,
};

/** The editor's own form when it is as new as the text; otherwise the text, which the assistant may have edited. */
export function initialValue(editor: PlateEditor, source: EditorSource): Value {
  const fresh = source.contentJson && source.jsonVersion === source.version;
  if (fresh) return source.contentJson as Value;
  return editor.getApi(MarkdownPlugin).markdown.deserialize(source.contentText);
}

/** The markdown the model reads: empty blocks come out as a zero-width space, which is dropped. */
export function toMarkdown(editor: PlateEditor): string {
  const text = editor.getApi(MarkdownPlugin).markdown.serialize().replaceAll("\u200B", "");
  return text.trimEnd() + "\n";
}

export function toDocument(editor: PlateEditor): EditorDocument {
  return {
    contentText: toMarkdown(editor),
    contentJson: editor.children,
  };
}

export function outlineOf(value: Value): OutlineItem[] {
  const items: OutlineItem[] = [];
  value.forEach((node, index) => {
    const level = HEADING_LEVELS[node.type as string];
    const text = NodeApi.string(node).trim();
    if (level && text) items.push({ index, level, text });
  });
  return items;
}
