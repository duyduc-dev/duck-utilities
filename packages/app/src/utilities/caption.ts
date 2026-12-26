// "Bảng 1.1: ...", "Hình 2." and the same in English; "Hình 1.1 cho thấy" is a sentence, not a caption
const CAPTION = /^\s*(bảng|table|hình|figure)\s+\d+(?:\.\d+)*\s*[:.](?!\d)/iu;

/** The classes of a paragraph that is the caption of a table or a figure, which the print styles know too. */
export function captionClass(text: string) {
  const match = CAPTION.exec(text.normalize("NFC"));
  if (!match) return "";
  const kind = /^(bảng|table)$/i.test(match[1]) ? "table" : "figure";
  return `pdf-caption pdf-caption-${kind}`;
}
