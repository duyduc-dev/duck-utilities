/** The address the user shares: the full page of the artifact, on this site. */
export const artifactLink = (id: string): string => `${window.location.origin}/artifacts/${id}`;

/** Latin letters without their diacritics. Marks in other scripts (kana voicing, vowel signs) stay. */
function withoutDiacritics(text: string): string {
  return text
    .normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFC");
}

/** A file name for the download: the title without diacritics and characters a file name cannot have. */
function baseName(title: string): string {
  const printable = Array.from(withoutDiacritics(title)).filter((char) => char.charCodeAt(0) >= 32);
  const name = printable
    .join("")
    .replace(/[\\/:*?"<>|]/g, "")
    .trim();
  return name.replace(/\s+/g, "_") || "document";
}

export const markdownFileName = (title: string): string => `${baseName(title)}.md`;

export const pdfFileName = (title: string): string => `${baseName(title)}.pdf`;
