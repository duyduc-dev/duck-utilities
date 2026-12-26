import type { ReactNode } from "react";
import { common, createLowlight } from "lowlight";
import type { CodeNode } from "../models";

const lowlight = createLowlight(common);

const toElements = (nodes: CodeNode[]): ReactNode[] =>
  nodes.map((node, index) =>
    node.type === "text" ? (
      node.value
    ) : (
      <span key={index} className={String(node.properties?.className ?? "").replaceAll(",", " ")}>
        {toElements(node.children ?? [])}
      </span>
    ),
  );

interface HighlightedProps {
  code: string;
  language?: string;
}

export default function Highlighted({ code, language }: HighlightedProps) {
  if (!language || !lowlight.registered(language)) return code;
  return toElements(lowlight.highlight(language, code).children);
}
