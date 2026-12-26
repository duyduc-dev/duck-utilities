import { captionClass } from "@/utilities/caption";

interface Node {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
}

const textOf = (node: Node): string => node.value ?? node.children?.map(textOf).join("") ?? "";

function mark(node: Node) {
  if (node.tagName === "p") {
    const classes = captionClass(textOf(node));
    if (classes) node.properties = { ...node.properties, className: classes.split(" ") };
    return;
  }
  node.children?.forEach(mark);
}

/** Marks the paragraphs of a document that are captions of a table or a figure. */
export const rehypeCaptions = () => mark;
