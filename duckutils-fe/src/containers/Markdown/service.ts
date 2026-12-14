/** What must be left as written inside a line: code spans, bare addresses and whole display formulas. */
const VERBATIM =
  /((?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)|https?:\/\/[^\s<>()[\]]+|(?<!\\)\$\$[\s\S]*?\$\$)/;
const FENCE = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})/;
const LIST_ITEM = /^[ \t]*(?:>[ \t]*)*(?:[-*+]|\d{1,9}[.)])\s/;

/** Runs `change` on the prose between the verbatim parts of a stretch of lines. */
function inProse(text: string, change: (prose: string) => string) {
  // split() also hands back the run of backticks of a code span, which is dropped
  const parts = text.split(VERBATIM);
  let result = "";
  for (let index = 0; index < parts.length; index += 3) {
    result += change(parts[index]) + (parts[index + 1] ?? "");
  }
  return result;
}

/**
 * Runs `change` on every part of a Markdown text that is not code. A code block that is still being written
 * (the reply is streaming) is code already.
 */
function outsideCode(text: string, change: (prose: string) => string) {
  const chunks: { code: boolean; lines: string[] }[] = [];
  let fence = "";
  let inList = false;
  let blank = true;
  let indented = false;

  for (const line of text.split("\n")) {
    const marker = FENCE.exec(line)?.[1];
    let code = !!fence || !!marker;
    if (fence) {
      const closes = marker?.[0] === fence[0] && marker.length >= fence.length;
      if (closes && line.trim().endsWith(marker)) fence = "";
    } else if (marker) {
      fence = marker;
    } else {
      // four spaces after a blank line start a code block, except under a list item
      indented = !inList && (blank || indented) && /^(?: {4}|\t)/.test(line);
      code = indented;
      if (LIST_ITEM.test(line)) inList = true;
      else if (/^\S/.test(line)) inList = false;
    }
    blank = !line.trim();
    const last = chunks[chunks.length - 1];
    if (last?.code === code) last.lines.push(line);
    else chunks.push({ code, lines: [line] });
  }

  return chunks
    .map(({ code, lines }) => (code ? lines.join("\n") : inProse(lines.join("\n"), change)))
    .join("\n");
}

/**
 * Models write math as \( ... \) and \[ ... \], which Markdown reads as escaped brackets.
 * Rewrite them as $$ ... $$ for remark-math, but never inside code.
 */
export function withMathDelimiters(text: string) {
  return outsideCode(text, (prose) =>
    prose
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, math: string) => `\n\n$$\n${math.trim()}\n$$\n\n`)
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, math: string) => `$$${math.trim()}$$`),
  );
}

/**
 * The single dollars of a line that cannot be math. The same rule as Pandoc: an opening $ has no space after
 * it; a closing $ has no space before it and no digit after it. `literal` are dollars already written as such.
 */
function strayDollars(line: string, literal: ReadonlySet<number> = new Set()) {
  const dollars = [...line.matchAll(/(?<![\\$])\$(?!\$)/g)]
    .map((match) => match.index)
    .filter((at) => !literal.has(at));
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
  return stray;
}

const eachLine = (text: string, change: (line: string) => string) =>
  text.split("\n").map(change).join("\n");

/** The line with a backslash before each of these places. */
const escapeAt = (line: string, places: ReadonlySet<number>) =>
  line
    .split("")
    .map((char, index) => (places.has(index) ? `\\${char}` : char))
    .join("");

/**
 * For text where $...$ is inline math: a $ that cannot be math is marked as a dollar sign, so "costs $5 and
 * $10" is not read as a formula. Code and display math are left alone.
 */
export function escapeCurrencyDollars(text: string) {
  return outsideCode(text, (prose) =>
    eachLine(prose, (line) => escapeAt(line, strayDollars(line))),
  );
}

/**
 * The way back, for Markdown the editor wrote: it marks every dollar sign as one, which is only needed where
 * the dollar would otherwise be read as math. The others are written plain, as they were.
 */
export function unescapeCurrencyDollars(text: string) {
  return outsideCode(text, (prose) =>
    eachLine(prose, (line) => {
      // the line without the marks, and where each marked dollar is in it
      const parts = line.split(/(?<!\\)\\(?=\$(?!\$))/);
      const marked: number[] = [];
      let length = 0;
      for (const part of parts.slice(0, -1)) {
        length += part.length;
        marked.push(length);
      }
      const plain = parts.join("");

      // a mark that has to stay takes its dollar out of the pairing, which is then looked at again
      const kept = new Set<number>();
      for (;;) {
        const stray = strayDollars(plain, kept);
        const needed = marked.filter((at) => !kept.has(at) && !stray.has(at));
        if (needed.length === 0) break;
        kept.add(needed[0]);
      }
      return escapeAt(plain, kept);
    }),
  );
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
