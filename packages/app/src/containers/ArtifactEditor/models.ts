import type { ReactNode } from "react";
import type { Value } from "platejs";

/** What the editor hands over to be saved: both forms of the same document. */
export interface EditorDocument {
  contentText: string;
  contentJson: Value;
}

/** What the editor starts from. The JSON is used only when it is not behind the text. */
export interface EditorSource {
  contentText: string;
  contentJson: unknown[] | null;
  jsonVersion: number | null;
  version: number;
}

export interface OutlineItem {
  /** Position among the blocks of the document. */
  index: number;
  level: 1 | 2 | 3;
  text: string;
}

export type TextMark = "bold" | "italic" | "strikethrough" | "code";

/** The text commands of an open editor, for the ribbon above it. */
export interface FormatControls {
  marks: Record<TextMark, boolean>;
  link: boolean;
  /** The style of the block the cursor is in; nothing in a list. */
  style?: string;
  list?: string;
  quote: boolean;
  canImage: boolean;
  /** Missing when there is nothing to undo or redo. */
  undo?: () => void;
  redo?: () => void;
  toggleMark: (mark: TextMark) => void;
  editLink: () => void;
  toggleList: (type: string) => void;
  toggleQuote: () => void;
  setStyle: (type: string) => void;
  insert: (block: string) => void;
}

/** Where the screen wants the editor's commands drawn, and how. */
export interface FormatSlot {
  element: HTMLElement | null;
  render: (format: FormatControls) => ReactNode;
}

/** What the rest of the screen may ask of an open editor. */
export interface EditorControls {
  /** Hands over what was typed in the last moments, without waiting for the pause. */
  flush: () => void;
  /** True while something typed has not been handed over yet. */
  isDirty: () => boolean;
}
