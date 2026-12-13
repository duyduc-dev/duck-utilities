/* A .docx or .md file as a Library document. */
import type { ArtifactSummary } from "@/api/artifacts/models";
import { htmlToMarkdown } from "@/utilities/htmlToMarkdown";

/** The most the server keeps in a document. */
export const MAX_DOCUMENT_BYTES = 200 * 1024;

export const isDocumentName = (name: string) => /\.(docx|md)$/i.test(name);

export const titleOf = (name: string) =>
  [...(name.replace(/\.(docx|md)$/i, "").trim() || name)].slice(0, 255).join("");

/** The text of the file as Markdown; pictures are left out, they would not fit in a document. */
export async function toMarkdown(file: File) {
  if (!/\.docx$/i.test(file.name)) return (await file.text()).replaceAll("\0", "");
  // loaded only when there is a DOCX to read
  const { default: mammoth } = await import("mammoth");
  const { value } = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    { convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: "" })) },
  );
  return htmlToMarkdown(value);
}

/** Made by an earlier try: the same title and the same beginning. */
export const isAlreadyThere = (found: ArtifactSummary[], title: string, content: string) =>
  found.some(
    (document) =>
      document.title === title &&
      document.preview.trim() !== "" &&
      content.trim().startsWith(document.preview.trim()),
  );
