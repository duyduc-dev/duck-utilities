import type { ArtifactSummary } from "@/api/artifacts/models";

/** The two lists to choose from: a document of this chat is listed once, in the first one. */
export function buildPickerItems(
  inChat: ArtifactSummary[],
  library: ArtifactSummary[],
  query: string,
) {
  const needle = query.toLowerCase();
  const chatIds = new Set(inChat.map((item) => item.id));
  return {
    chatItems: inChat.filter((item) => item.title.toLowerCase().includes(needle)),
    libraryItems: library.filter((item) => !chatIds.has(item.id)),
  };
}
