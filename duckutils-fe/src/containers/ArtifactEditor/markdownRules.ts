import {
  convertNodesDeserialize,
  convertNodesSerialize,
  defaultRules,
  serializeMd,
  type MdRules,
} from "@platejs/markdown";
import { KEYS, NodeApi, type Descendant, type TElement } from "platejs";
import type { CalloutVariant } from "./Callout/models";
import { CALLOUT_VARIANTS } from "./Callout/constants";
import { TOGGLE_SUMMARY } from "./Toggle/plugin";

/*
 * How the blocks that Markdown has no syntax for are written, so that the model can read and write them:
 *   callout  ->  > [!NOTE]  (GitHub's alerts)
 *   toggle   ->  <details><summary>Title</summary> ... </details>
 * Text and highlight colours cannot be written; they stay in the editor's own form until the text around them is
 * rewritten (see `mergeIntoDocument`).
 */

const ALERT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n?/i;

// <details [open]>, then an optional <summary> (with an optional heading inside), then maybe the content and </details>
const DETAILS_OPEN =
  /^<details(\s+open)?\s*>\s*(?:<summary>\s*(?:<h([1-3])>)?([\s\S]*?)(?:<\/h[1-3]>)?\s*<\/summary>)?\s*([\s\S]*?)\s*(<\/details>)?\s*$/i;
const DETAILS_CLOSE = /^\s*<\/details>\s*$/i;

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const unescapeHtml = (text: string) =>
  text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
  [key: string]: unknown;
}

/**
 * A remark plugin: the html blocks `<details>` ... `</details>` of the top level, and what lies between them, become
 * one `details` node, which the rules below turn into a toggle. Toggles can nest.
 */
export function remarkDetails() {
  return (input: unknown) => {
    const tree = input as MdastNode;
    const root: MdastNode[] = [];
    const open: MdastNode[] = [];
    const target = () => (open.length > 0 ? (open[open.length - 1].children as MdastNode[]) : root);

    for (const node of tree.children ?? []) {
      if (node.type === "html" && typeof node.value === "string") {
        const start = DETAILS_OPEN.exec(node.value.trim());
        if (start && /^<details/i.test(node.value.trim())) {
          const details: MdastNode = {
            type: "details",
            open: !!start[1],
            level: start[2] ? Number(start[2]) : undefined,
            summary: unescapeHtml((start[3] ?? "").trim()),
            children: [],
          };
          // content in the same html block (no blank line after the title) is kept as a paragraph
          if (start[4]) {
            details.children?.push({
              type: "paragraph",
              children: [{ type: "text", value: unescapeHtml(start[4]) }],
            });
          }
          target().push(details);
          if (!start[5]) open.push(details);
          continue;
        }
        if (open.length > 0 && DETAILS_CLOSE.test(node.value)) {
          open.pop();
          continue;
        }
      }
      target().push(node);
    }
    tree.children = root;
  };
}

const emptyParagraph = (): Descendant => ({ type: KEYS.p, children: [{ text: "" }] });

export const markdownRules: MdRules = {
  // a quote that starts with [!NOTE] (or TIP, IMPORTANT, WARNING, CAUTION) is a callout
  blockquote: {
    deserialize: (mdastNode, deco, options) => {
      const node = mdastNode as unknown as MdastNode;
      const first = node.children?.[0];
      const firstText = first?.type === "paragraph" ? first.children?.[0] : undefined;
      const alert = firstText?.type === "text" ? ALERT.exec(firstText.value ?? "") : null;
      if (!first || !firstText || !alert) {
        return defaultRules.blockquote!.deserialize!(mdastNode, deco, options);
      }

      // the marker is taken off; what is left of its paragraph stays
      firstText.value = (firstText.value ?? "").slice(alert[0].length);
      if (!firstText.value) first.children?.shift();
      const body = first.children?.length ? node.children! : node.children!.slice(1);
      const children = convertNodesDeserialize(body as never, deco, options);

      return {
        type: KEYS.callout,
        variant: alert[1].toLowerCase(),
        children: children.length > 0 ? children : [emptyParagraph()],
      } as never;
    },
    serialize: defaultRules.blockquote!.serialize,
  },
  callout: {
    serialize: (node, options) => {
      const { children, variant } = node as unknown as {
        children: Descendant[];
        variant?: CalloutVariant;
      };
      const kind = variant && variant in CALLOUT_VARIANTS ? variant : "note";
      return {
        type: "blockquote",
        children: [
          { type: "html", value: `[!${kind.toUpperCase()}]` },
          ...convertNodesSerialize(children, options),
        ],
      } as never;
    },
  },

  details: {
    deserialize: ((mdastNode: unknown, deco: never, options: never) => {
      const node = mdastNode as MdastNode & { open: boolean; level?: number; summary: string };
      const body = convertNodesDeserialize((node.children ?? []) as never, deco, options);
      return {
        type: KEYS.toggle,
        open: node.open,
        children: [
          { type: TOGGLE_SUMMARY, level: node.level, children: [{ text: node.summary }] },
          ...(body.length > 0 ? body : [emptyParagraph()]),
        ],
      };
    }) as never,
  },
  toggle: {
    serialize: (node, options) => {
      const { children, open } = node as unknown as { children: TElement[]; open?: boolean };
      const [summary, ...body] = children;
      const level = (summary as { level?: number }).level;
      const title = escapeHtml(NodeApi.string(summary).replace(/\s+/g, " ").trim());
      const heading = level ? `<h${level}>${title}</h${level}>` : title;
      const inner = body.length > 0 ? serializeMd(options.editor!, { value: body }).trimEnd() : "";
      return {
        type: "html",
        value: `<details${open === false ? "" : " open"}>\n<summary>${heading}</summary>\n\n${inner}\n\n</details>`,
      } as never;
    },
  },

  // colours are not written in Markdown (it would take HTML or MDX): the text comes out plain
  backgroundColor: { mark: false },
  color: { mark: false },
  fontFamily: { mark: false },
  fontSize: { mark: false },
  fontWeight: { mark: false },
};
