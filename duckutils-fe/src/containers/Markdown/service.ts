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

/**
 * For text where $...$ is inline math: a $ that cannot be math stays a dollar sign, so "costs $5 and $10" is
 * not read as a formula. The same rule as Pandoc: an opening $ has no space after it; a closing $ has no space
 * before it and no digit after it. Block math ($$) and code are left alone.
 */
export function escapeCurrencyDollars(text: string) {
  return text
    .split(CODE)
    .map((part, index) => {
      if (index % 2 === 1) return part;

      return part
        .split("\n")
        .map((line) => {
          if (line.includes("$$")) return line;

          const dollars = [...line.matchAll(/(?<!\\)\$/g)].map((match) => match.index);
          const stray = new Set<number>();
          let open: number | null = null;

          for (const at of dollars) {
            const before = line[at - 1] ?? " ";
            const after = line[at + 1] ?? " ";
            const canClose = !/\s/.test(before) && !/\d/.test(after);
            const canOpen = !/\s/.test(after);

            if (open !== null && canClose) {
              open = null;
            } else if (canOpen) {
              // an opening $ that never closed is a dollar sign
              if (open !== null) stray.add(open);
              open = at;
            } else {
              stray.add(at);
            }
          }
          if (open !== null) stray.add(open);

          return [...line].map((char, at) => (stray.has(at) ? "\\$" : char)).join("");
        })
        .join("\n");
    })
    .join("");
}

/** Whether a fenced block, as written in the source, has its closing fence. */
export function isFenceClosed(block: string) {
  const lines = block.trimEnd().split("\n");
  const fence = /^(`{3,}|~{3,})/.exec(lines[0])?.[1];
  if (!fence || lines.length < 2) return false;
  // the last line may carry the indent or quote marks of the list or quote the block is in
  const last = lines[lines.length - 1].replace(/^[\s>]*/, "");
  return last.startsWith(fence) && [...last].every((char) => char === fence[0]);
}

/** Whether the text ends inside a widget that is still being written. */
export function hasOpenWidget(source: string) {
  const at = source.lastIndexOf("```html-widget");
  return at !== -1 && !isFenceClosed(source.slice(at));
}
