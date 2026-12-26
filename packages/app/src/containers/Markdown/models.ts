import type { Options } from "react-markdown";

/** A code block that can be opened in a side panel. */
export interface MarkdownFile {
  name: string;
  code: string;
}

export type RehypePlugins = NonNullable<Options["rehypePlugins"]>;
