// Checks that the vi and en locale files have the same keys, and lists UI text still written in the code.
// Usage: node scripts/i18n-check.mjs   (exit code 1 if anything is found)
// A line with "i18n-ignore" on it, or right after it, is skipped; "i18n-ignore-file" skips its whole file.
// It reads the code's shape, so it can miss a lone lower-case word: the typed keys and a look at both
// languages are the other half of the check.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync } from "@babel/core";

const root = fileURLToPath(new URL("..", import.meta.url));
let problems = 0;
const report = (text) => {
  problems += 1;
  console.log(text);
};

// ---- the same keys in both languages
const PLURAL = /_(zero|one|two|few|many|other)$/;
const flatten = (value, prefix = "") =>
  Object.entries(value).flatMap(([key, inner]) =>
    typeof inner === "object"
      ? flatten(inner, `${prefix}${key}.`)
      : [`${prefix}${key}`.replace(PLURAL, "")],
  );
const locale = (lng) => join(root, "public/locales", lng);
const namespaces = new Set([...readdirSync(locale("vi")), ...readdirSync(locale("en"))]);
for (const file of namespaces) {
  const keys = (lng) => {
    try {
      return new Set(flatten(JSON.parse(readFileSync(join(locale(lng), file), "utf8"))));
    } catch (error) {
      report(`${lng}/${file}: ${error.message}`);
      return new Set();
    }
  };
  const [vi, en] = [keys("vi"), keys("en")];
  for (const key of vi) if (!en.has(key)) report(`en/${file} is missing "${key}"`);
  for (const key of en) if (!vi.has(key)) report(`vi/${file} is missing "${key}"`);
}

// ---- text left in the code
const TEXT_ATTRIBUTES = new Set([
  "aria-label",
  "aria-description",
  "placeholder",
  "title",
  "alt",
  "label",
  "description",
  "submitLabel",
  "hint",
  "emptyText",
  "readyHint",
  "note",
  "removeLabel",
]);
const SKIP_ATTRIBUTES = new Set([
  "className",
  "class",
  "d",
  "viewBox",
  "style",
  "sandbox",
  "accept",
  "autoComplete",
  "type",
  "name",
  "id",
  "htmlFor",
  "role",
  "key",
  "to",
  "href",
  "variant",
  "size",
  "side",
  "align",
  "rel",
  "target",
]);
const SKIP_CALLS = new Set([
  "cn",
  "cva",
  "t",
  "querySelector",
  "querySelectorAll",
  "getElementById",
  "addEventListener",
  "removeEventListener",
]);
// written the same in every language (names, a formula), or not shown at all (keys, HTTP headers)
const ALLOWED = new Set([
  ...["DuckUtils", "Google", "PDF", "Word", "Markdown (.md)", "E = mc^2"],
  ...["Enter", "Escape", "Tab", "Files", "Authorization", "Bearer", "Bearer x"],
]);
// reads as a sentence or a capitalised word, not as an identifier, class list or address
const looksLikeText = (value) => {
  const text = value.trim();
  if (!/\p{L}{2}/u.test(text) || ALLOWED.has(text)) return false;
  if (/^\p{Lu}[\p{Ll}]+([.…!?]|$)/u.test(text)) return true;
  if (!/\s/.test(text)) return false;
  return (
    /^\p{Lu}[\p{Ll}’']*[ ,:]/u.test(text) || /\p{Ll}{2,} \p{Ll}{2,} \p{Ll}{2,}[.?…]$/u.test(text)
  );
};

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) &&
      entry.name !== "routeTree.gen.ts" &&
      !entry.name.endsWith(".d.ts")
      ? [path]
      : [];
  });

for (const path of files(join(root, "src"))) {
  const code = readFileSync(path, "utf8");
  if (code.includes("i18n-ignore-file")) continue;
  const lines = code.split("\n");
  const ast = parseSync(code, {
    filename: path,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ["jsx", "typescript"] },
  });
  const found = (node, value) => {
    const at = node.loc.start.line;
    if (lines[at - 1].includes("i18n-ignore") || lines[at - 2]?.includes("i18n-ignore")) return;
    report(`${relative(root, path)}:${at}: ${JSON.stringify(value.trim().slice(0, 80))}`);
  };
  const walk = (node) => {
    if (!node || typeof node.type !== "string") return;
    if (
      node.type.startsWith("TS") &&
      !["TSAsExpression", "TSSatisfiesExpression", "TSNonNullExpression"].includes(node.type)
    )
      return;
    if (/^(Import|ExportAll)/.test(node.type)) return;
    // a plain Error is for developers; other errors (ApiError, UserError) reach the screen
    if (node.type === "NewExpression" && node.callee.name === "Error") return;
    if (node.type === "CallExpression") {
      const name = node.callee.name ?? node.callee.property?.name;
      if (SKIP_CALLS.has(name) || node.callee.object?.name === "console") return;
    }
    if (node.type === "JSXAttribute") {
      const name = node.name.name;
      if (SKIP_ATTRIBUTES.has(name) || name.startsWith?.("data-")) return;
      if (
        TEXT_ATTRIBUTES.has(name) &&
        node.value?.type === "StringLiteral" &&
        /\p{L}{2}/u.test(node.value.value) &&
        !ALLOWED.has(node.value.value)
      ) {
        return found(node, node.value.value);
      }
    }
    if (node.type === "JSXText" && /\p{L}{2}/u.test(node.value) && !ALLOWED.has(node.value.trim()))
      found(node, node.value);
    if (node.type === "StringLiteral" && looksLikeText(node.value)) found(node, node.value);
    if (node.type === "TemplateLiteral") {
      const text = node.quasis.map((quasi) => quasi.value.cooked).join("x");
      if (looksLikeText(text)) found(node, text);
    }
    for (const [key, value] of Object.entries(node)) {
      if (["loc", "leadingComments", "trailingComments", "innerComments", "extra"].includes(key))
        continue;
      if (node.type === "ObjectProperty" && key === "key") continue;
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") walk(value);
    }
  };
  walk(ast.program);
}

console.log(
  problems ? `\n${problems} problem(s)` : "i18n: keys match, no UI text left in the code",
);
process.exit(problems ? 1 : 0);
