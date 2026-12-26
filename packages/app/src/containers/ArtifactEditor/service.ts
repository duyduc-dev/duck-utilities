import { MarkdownPlugin } from "@platejs/markdown";
import { escapeCurrencyDollars, unescapeCurrencyDollars } from "@/containers/Markdown/service";
import { SlashInputPlugin } from "@platejs/slash-command/react";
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

  const fromText = editor
    .getApi(MarkdownPlugin)
    .markdown.deserialize(escapeCurrencyDollars(source.contentText));
  if (!source.contentJson) return fromText;
  return mergeIntoDocument(editor, fromText, source.contentJson as Value);
}

/**
 * The text changed behind the editor's back (the assistant edited it), so the editor's form is older than it. Markdown
 * cannot hold everything the editor does (text and highlight colours), so a block whose Markdown is the same as before
 * keeps its editor form, and only the blocks that changed come from the text.
 */
function mergeIntoDocument(editor: PlateEditor, fresh: Value, old: Value): Value {
  const markdown = editor.getApi(MarkdownPlugin).markdown;
  const markdownOf = (block: Value[number]) =>
    markdown
      .serialize({ value: [block] })
      .replaceAll("\u200B", "")
      .trim();

  const kept = old.map((block) => ({
    block,
    markdown: markdownOf(block),
    used: false,
  }));
  let from = 0;

  return fresh.map((block) => {
    const text = markdownOf(block);
    // blocks keep their order: a match is looked for after the one matched before
    const at = kept.findIndex(
      (item, index) => index >= from && !item.used && item.markdown === text,
    );
    if (at === -1) return block;
    kept[at].used = true;
    from = at + 1;
    return kept[at].block;
  });
}

/** The markdown the model reads: empty blocks come out as a zero-width space, which is dropped. */
function toMarkdown(editor: PlateEditor): string {
  const text = editor.getApi(MarkdownPlugin).markdown.serialize().replaceAll("\u200B", "");
  return unescapeCurrencyDollars(text).trimEnd() + "\n";
}

export function toDocument(editor: PlateEditor): EditorDocument {
  return {
    contentText: toMarkdown(editor),
    contentJson: editor.children,
  };
}

/** The selected passage as Markdown, the form the assistant reads; empty when nothing is selected. */
export function selectionMarkdown(editor: PlateEditor): string {
  if (!editor.selection) return "";
  const value = editor.api.fragment<Value[number]>(editor.selection);
  if (!value || value.length === 0) return "";
  // the serializer writes a space at the edge of the text as an entity; the assistant needs the plain text
  const text = editor.getApi(MarkdownPlugin).markdown.serialize({ value });
  return unescapeCurrencyDollars(text).replaceAll("\u200B", "").replaceAll("&#x20;", " ").trim();
}

/** The block menu is a temporary node of the document: what is typed is saved once the menu has closed. */
export function isSlashOpen(editor: PlateEditor): boolean {
  return editor.api.some({
    match: { type: editor.getType(SlashInputPlugin.key) },
  });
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
