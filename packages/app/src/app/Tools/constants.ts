import { FileDocIcon, FileTextIcon } from "@phosphor-icons/react";

/** Every tool; the Tools page and the Dashboard both list from here, so a new tool shows up in both. */
export const TOOLS = [
  { to: "/tools/translate-pdf", name: "translatePdf", Icon: FileTextIcon },
  { to: "/tools/pdf-to-word", name: "pdfToWord", Icon: FileDocIcon },
] as const;

export type Tool = (typeof TOOLS)[number];
