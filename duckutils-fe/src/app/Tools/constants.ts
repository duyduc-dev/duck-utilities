import { FileDocIcon, FileTextIcon } from "@phosphor-icons/react";

/** Every tool; the Tools page and the Dashboard both list from here, so a new tool shows up in both. */
export const TOOLS = [
  {
    to: "/tools/translate-pdf",
    title: "Translate PDF",
    description: "Translate a document and keep its layout, figures and tables.",
    Icon: FileTextIcon,
  },
  {
    to: "/tools/pdf-to-word",
    title: "PDF to Word",
    description: "Turn a PDF into an editable Word file. The layout is approximate.",
    Icon: FileDocIcon,
  },
] as const;

export type Tool = (typeof TOOLS)[number];
