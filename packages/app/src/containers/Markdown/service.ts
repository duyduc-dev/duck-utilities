/** What must be left as written inside a line: code spans, bare addresses and whole display formulas. */
const VERBATIM =
  /((?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)|https?:\/\/[^\s<>()[\]]+|(?<!\\)\$\$[\s\S]*?\$\$)/;
const FENCE = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})/;
const LIST_ITEM = /^[ \t]*(?:>[ \t]*)*(?:[-*+]|\d{1,9}[.)])\s/;

const MATH_ENV = /^(?:aligned|split|gathered|align|alignat|multline|eqnarray)\*?$/;
const MATH_TOKEN = /(`+)[\s\S]*?\1|(?<!\\)\$\$|\\begin\{([a-z]+\*?)\}|\\end\{([a-z]+\*?)\}/g;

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
function outsideCode(
  text: string,
  change: (prose: string) => string,
  /** Runs on a whole stretch of non-code text first, before it is cut into prose and verbatim parts. */
  repair: (stretch: string) => string = (stretch) => stretch,
) {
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
    .map(({ code, lines }) => (code ? lines.join("\n") : inProse(repair(lines.join("\n")), change)))
    .join("\n");
}

/**
 * A reply can lose the opening of a display formula: it starts at the first row and only has
 * `\end{aligned} $$`. Put the opening back (`$$` and `\begin{aligned}` before the first row) and set the
 * closing `$$` on its own line, so what follows it is read as Markdown again. Text that is cut off, or
 * whose math is complete, is returned as it is.
 */
function restoreMathOpening(text: string) {
  const open: string[] = [];
  let inDisplay = false;
  let from = 0; // where the text after the last `$$` begins
  let result = "";
  let done = 0;

  for (const token of text.matchAll(MATH_TOKEN)) {
    const [whole, , begin, end] = token;
    const at = token.index;
    if (whole.startsWith("`") || at < done) continue;
    if (begin) {
      open.push(begin);
    } else if (end) {
      if (!MATH_ENV.test(end) || inDisplay) continue;
      if (open.length) {
        open.pop();
        continue;
      }
      const closing = /^[ \t]*\n?[ \t]*\$\$(?!\$)/.exec(text.slice(at + whole.length));
      if (!closing) continue;
      // the start: the line of the first row in the paragraph, else the line of the \end
      let paragraph = from;
      for (const gap of text.slice(from, at).matchAll(/\n[ \t]*\n/g)) {
        paragraph = from + gap.index + gap[0].length;
      }
      const before = text.slice(paragraph, at);
      const row = /^[^\n]*(?<!\\)&/m.exec(before);
      const start = paragraph + (row ? row.index : before.lastIndexOf("\n") + 1);
      const tail = at + whole.length + closing[0].length;
      result += `${text.slice(done, start)}$$\n\\begin{${end}}\n${text.slice(start, at)}${whole}\n$$\n\n`;
      // what follows the closing $$ starts on a line of its own
      done = tail + /^\s*/.exec(text.slice(tail))![0].length;
      from = done;
    } else {
      inDisplay = !inDisplay;
      from = at + 2;
    }
  }
  return result + text.slice(done);
}

/**
 * remark-math reads what follows an opening `$$` on its line as the block's meta and drops it, so
 * `$$\begin{aligned}` loses its `\begin`, KaTeX fails and the rest of the reply is one paragraph. Put the
 * content of a multi-line display block on lines of its own: a line break after the opening `$$` and
 * before the closing `$$`, and the text after the closing `$$` in a paragraph of its own. A formula that
 * opens and closes on one line (`$$x$$`) is left as it is.
 */
function normalizeDisplayMath(text: string) {
  const out: string[] = [];
  let inBlock = false;

  for (const line of text.split("\n")) {
    const indent = /^[ \t]*/.exec(line)![0];
    if (!inBlock) {
      const rest = /^[ \t]*\$\$(?!\$)(.*)$/.exec(line)?.[1];
      if (rest === undefined || /(?<!\\)\$\$/.test(rest)) {
        out.push(line);
        continue;
      }
      inBlock = true;
      out.push(`${indent}$$`);
      if (rest.trim()) out.push(indent + rest.trim());
      continue;
    }
    const close = /(?<!\\)\$\$/.exec(line);
    if (!close) {
      out.push(line);
      continue;
    }
    inBlock = false;
    const before = line.slice(0, close.index);
    const after = line.slice(close.index + 2).trim();
    if (before.trim()) out.push(before.trimEnd());
    out.push(`${indent}$$`);
    if (after) out.push("", indent + after);
  }
  return out.join("\n");
}

/**
 * Models write math as \( ... \) and \[ ... \], which Markdown reads as escaped brackets.
 * Rewrite them as $$ ... $$ for remark-math, but never inside code.
 */
export function withMathDelimiters(text: string) {
  return outsideCode(
    text,
    (prose) =>
      prose
        .replace(/\\\[([\s\S]+?)\\\]/g, (_, math: string) => `\n\n$$\n${math.trim()}\n$$\n\n`)
        .replace(/\\\(([\s\S]+?)\\\)/g, (_, math: string) => `$$${math.trim()}$$`),
    (stretch) => normalizeDisplayMath(restoreMathOpening(stretch)),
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
