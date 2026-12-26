import type { ArtifactSummary } from "@/api/artifacts/models";

/** The start of a document for a card: the Markdown marks are taken out and the lines run together. */
export function previewText(markdown: string): string {
  return markdown
    .replace(/```[\w-]*/g, "")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/^\[[ xX]\]\s*/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The pinned artifacts go first in their own group; each group keeps the order the server gave. */
export function groupByPinned(artifacts: ArtifactSummary[]) {
  return {
    pinned: artifacts.filter((artifact) => artifact.pinned),
    others: artifacts.filter((artifact) => !artifact.pinned),
  };
}
