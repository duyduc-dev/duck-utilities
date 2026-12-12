/** The address the user shares: the full page of the artifact, on this site. */
export const artifactLink = (id: string): string => `${window.location.origin}/artifacts/${id}`;

/** A file name for the download: the title without characters a file name cannot have. */
function baseName(title: string): string {
  const printable = Array.from(title).filter((char) => char.charCodeAt(0) >= 32);
  const name = printable
    .join("")
    .replace(/[\\/:*?"<>|]/g, "")
    .trim();
  return name.replace(/\s+/g, "_") || "document";
}

export const markdownFileName = (title: string): string => `${baseName(title)}.md`;

export const pdfFileName = (title: string): string => `${baseName(title)}.pdf`;
