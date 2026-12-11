const CODE = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/;

/**
 * Models write math as \( ... \) and \[ ... \], which Markdown reads as escaped brackets.
 * Rewrite them as $$ ... $$ for remark-math, but never inside code.
 */
export function withMathDelimiters(text: string) {
  return text
    .split(CODE)
    .map((part, index) => {
      const isCode = index % 2 === 1;
      if (isCode) return part;
      return part
        .replace(/\\\[([\s\S]+?)\\\]/g, (_, math: string) => `\n\n$$\n${math.trim()}\n$$\n\n`)
        .replace(/\\\(([\s\S]+?)\\\)/g, (_, math: string) => `$$${math.trim()}$$`);
    })
    .join("");
}
