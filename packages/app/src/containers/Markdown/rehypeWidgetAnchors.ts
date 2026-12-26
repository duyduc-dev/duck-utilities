import type { ComponentProps, ComponentType } from "react";
import type { Components } from "react-markdown";
import { ContentsWrapper } from "./ContentsWrapper";
import { isFenceClosed } from "./service";

/*
 * A reply can be rewritten as a whole (after its review). React tells the blocks of a text apart by tag and
 * position, so a block added before a widget would remount it, and one moved past it would move its iframe,
 * which reloads it. Here each block holding a widget gets a wrapper named after the widget's code, and the text
 * between them a wrapper named after the widget before it: the wrappers keep their order, the widgets their state.
 */

interface Node {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

function widgetsIn(node: Node): Node[] {
  const names = node.properties?.className;
  if (node.tagName === "code" && Array.isArray(names) && names.includes("language-html-widget")) {
    return [node];
  }
  return (node.children ?? []).flatMap(widgetsIn);
}

function hash(text: string) {
  let value = 5381;
  for (let at = 0; at < text.length; at++) value = (value * 33 + text.charCodeAt(at)) | 0;
  return (value >>> 0).toString(36);
}

/** A rehype plugin. It adds the wrappers it makes to `components`, which must be the ones given to render. */
export function widgetAnchors({ source, components }: { source: string; components: Components }) {
  const named = components as Record<string, ComponentType<ComponentProps<"div">>>;

  return (tree: Node) => {
    if (widgetsIn(tree).length === 0) return;

    const seen = new Map<string, number>();
    const groups: Node[] = [];
    let text: Node | null = null;
    let after = "start";
    const wrap = (tagName: string, children: Node[]) => {
      named[tagName] = ContentsWrapper;
      const node = { type: "element", tagName, properties: {}, children };
      groups.push(node);
      return node;
    };

    for (const child of tree.children ?? []) {
      const found = widgetsIn(child);
      if (found.length === 0) {
        text ??= wrap(`md-text-${after}`, []);
        text.children?.push(child);
        continue;
      }
      const id = found
        .map(({ position, children }) => {
          const block = source.slice(position?.start.offset, position?.end.offset);
          // one still being written changes with every piece: a name by its code would remount it each time
          return isFenceClosed(block) ? hash(children?.[0]?.value ?? "") : "open";
        })
        .join("-");
      const count = seen.get(id) ?? 0;
      seen.set(id, count + 1);
      after = `${id}-${count}`;
      wrap(`md-widget-${after}`, [child]);
      text = null;
    }
    tree.children = groups;
  };
}
