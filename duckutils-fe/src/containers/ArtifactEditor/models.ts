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
