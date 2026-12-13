/* The HTML a DOCX is turned into (headings, paragraphs, lists, tables, emphasis, links), as Markdown. */

const escape = (value: string) => value.replace(/[\\`*_[\]<>~]/g, "\\$&");

/** A paragraph that happens to start like a block stays a paragraph. */
const escapeStart = (value: string) =>
  value.replace(/^(\s*)([#>+-]|\d+(?=[.)]))/, (_, space: string, mark: string) =>
    /\d/.test(mark) ? `${space}${mark}\\` : `${space}\\${mark}`,
  );

const MARKS: Record<string, string> = {
  STRONG: "**",
  B: "**",
  EM: "*",
  I: "*",
  S: "~~",
  DEL: "~~",
};

/** Emphasis marks must touch the words, so the spaces go outside them. */
function wrap(value: string, mark: string) {
  const [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(value)!;
  return words ? `${before}${mark}${words}${mark}${after}` : value;
}

function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escape(node.textContent!.replace(/\s+/g, " "));
  if (!(node instanceof Element)) return "";
  if (node.tagName === "BR") return "\\\n";
  const inside = [...node.childNodes].map(inline).join("");
  const href = node.getAttribute("href") ?? "";
  if (node.tagName === "A" && /^(https?:|mailto:)/i.test(href)) {
    return `[${inside}](${href.replace(/[()\s]/g, encodeURIComponent)})`;
  }
  return MARKS[node.tagName] ? wrap(inside, MARKS[node.tagName]) : inside;
}

const isList = (node: Node) => node instanceof Element && /^(UL|OL)$/.test(node.tagName);

function listOf(element: Element): string {
  return [...element.children]
    .map((item, index) => {
      const marker = element.tagName === "OL" ? `${index + 1}. ` : "- ";
      const nodes = [...item.childNodes];
      const own = nodes
        .filter((node) => !isList(node))
        .map(inline)
        .join("")
        .trim();
      const nested = nodes
        .filter(isList)
        .map((node) => listOf(node as Element))
        .join("\n");
      const indented = nested.replace(/^/gm, " ".repeat(marker.length));
      return `${marker}${own}${nested ? `\n${indented}` : ""}`;
    })
    .join("\n");
}

function tableOf(table: Element) {
  const rows = [...table.querySelectorAll("tr")].map((row) =>
    [...row.children].map((cell) =>
      [...cell.childNodes]
        .map(inline)
        .join(" ")
        .replaceAll("\\\n", " ")
        .replaceAll("|", "\\|")
        .trim(),
    ),
  );
  const width = Math.max(0, ...rows.map((row) => row.length));
  if (!width) return "";
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  const [head, ...body] = rows;
  return [line(head), line(Array(width).fill("---")), ...body.map(line)].join("\n");
}

function block(element: Element): string {
  const heading = /^H([1-6])$/.exec(element.tagName);
  if (heading) return `${"#".repeat(Number(heading[1]))} ${inline(element).trim()}`;
  if (isList(element)) return listOf(element);
  if (element.tagName === "TABLE") return tableOf(element);
  return escapeStart(inline(element).trim());
}

export function htmlToMarkdown(html: string) {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  return [...body.children].map(block).filter(Boolean).join("\n\n");
}
