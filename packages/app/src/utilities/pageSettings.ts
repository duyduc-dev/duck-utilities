/* How a document is set: the same rules style it on screen and in its PDF. */
import type { DocumentFont, PageSettings } from "@/api/artifacts/models";

export const DEFAULT_PAGE_SETTINGS: PageSettings = {
  fontFamily: "app",
  fontSize: 10,
  marginTop: 20,
  marginBottom: 20,
  marginLeft: 30,
  marginRight: 20,
  pageWidth: "auto",
  justify: true,
  indent: false,
};

export const FONT_SIZE = { min: 8, max: 32 };
export const MARGIN_MM = { min: 0, max: 60 };

/** Names of fonts, not words to translate. */
export const DOCUMENT_FONTS: Record<DocumentFont, { label: string; stack: string }> = {
  app: { label: "JetBrains Mono", stack: "'JetBrains Mono Variable', monospace" }, // i18n-ignore
  // i18n-ignore
  times: { label: "Times New Roman", stack: "'Times New Roman', 'Liberation Serif', Tinos, serif" },
  arial: { label: "Arial", stack: "Arial, 'Liberation Sans', Arimo, sans-serif" }, // i18n-ignore
  // i18n-ignore
  courier: { label: "Courier New", stack: "'Courier New', 'Liberation Mono', Cousine, monospace" },
};

/** The paper is A4; the screen follows it unless the page takes the width it is given. */
export const A4_MM = { width: 210, height: 297 };

/** How far along a length something is, for a style. */
export const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

/** A length of the paper as a share of the width of the sheet on screen. */
const ofSheetWidth = (mm: number) => `${Math.round((mm / A4_MM.width) * 10000) / 100}cqw`;

/** `digits` decimals: margins keep a tenth of a millimetre (Word's 2.54 cm), the size is whole. */
const clamp = (
  value: unknown,
  { min, max }: { min: number; max: number },
  fallback: number,
  digits = 0,
) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Number(value.toFixed(digits))))
    : fallback;

/** The settings of a document: what is stored, the defaults for what is not or cannot be used. */
export function pageSettingsOf(stored: Partial<PageSettings> | null | undefined): PageSettings {
  const given = { ...DEFAULT_PAGE_SETTINGS, ...stored };
  const margin = (side: "marginTop" | "marginBottom" | "marginLeft" | "marginRight") =>
    clamp(given[side], MARGIN_MM, DEFAULT_PAGE_SETTINGS[side], 1);
  return {
    fontFamily:
      given.fontFamily in DOCUMENT_FONTS ? given.fontFamily : DEFAULT_PAGE_SETTINGS.fontFamily,
    fontSize: clamp(given.fontSize, FONT_SIZE, DEFAULT_PAGE_SETTINGS.fontSize),
    marginTop: margin("marginTop"),
    marginBottom: margin("marginBottom"),
    marginLeft: margin("marginLeft"),
    marginRight: margin("marginRight"),
    pageWidth: given.pageWidth === "a4" ? "a4" : "auto",
    justify: given.justify !== false,
    indent: given.indent === true,
  };
}

/** The text of a document under `root`: fonts, headings, paragraphs, captions, lists, tables, code. */
function documentCss(root: string, settings: PageSettings) {
  const { fontSize, justify, indent } = settings;
  const size = (base: number) => `${Math.round(((fontSize * base) / 13) * 100) / 100}pt`;
  const paragraphs = ":is(p, .document-paragraph)";
  const boxed = ":is(li, td, th, blockquote, figure, figcaption, .slate-callout)";
  return `
${root} { font-family: ${DOCUMENT_FONTS[settings.fontFamily].stack}; font-size: ${fontSize}pt; line-height: 1.5; }
${root} .document-body { gap: 0; line-height: 1.5; }
${root} .document-body > :first-child { margin-top: 0; }
${root} :is(h1, h2, h3, h4) { font-family: inherit; font-weight: 700; line-height: 1.3; letter-spacing: normal; margin: 12pt 0 6pt; }
${root} h1 { font-size: ${size(18)}; text-align: center; }
${root} h2 { font-size: ${size(16)}; }
${root} h3 { font-size: ${size(14)}; }
${root} h4 { font-size: ${size(13)}; }
${root} ${paragraphs} { text-align: ${justify ? "justify" : "left"}; text-indent: ${indent ? "1cm" : "0"}; }
${root} p { margin: 0 0 6pt; }
${root} .document-paragraph { margin: 0; padding: 0 0 6pt; }
${root} :is(td, th) .document-paragraph { padding: 0; }
${root} ${boxed} ${paragraphs}, ${root} :is(td, th, blockquote, .slate-callout) { text-align: left; text-indent: 0; }
${root} :is(p:has(> img:only-child), p:has(> .katex-display), .slate-img) { text-align: center; text-indent: 0; }
${root} .slate-img img { margin-inline: auto; }
${root} .pdf-caption { text-align: center; text-indent: 0; font-style: italic; }
${root} :is(ul, ol) { margin: 0 0 6pt; padding-left: 2em; }
${root} li { margin: 0; }
${root} blockquote { margin: 0 0 6pt; padding-left: 12px; border-left: 3px solid #bbb; }
${root} table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-bottom: 6pt; font-size: inherit; line-height: 1.3; }
${root} :is(td, th) { border: 1px solid #999; padding: 4px 8px; text-align: left; vertical-align: top; }
${root} pre { margin-bottom: 6pt; line-height: 1.3; text-align: left; white-space: pre-wrap; }
${root} :is(pre, code) { font-size: 0.85em; }
${root} pre code { font-size: 1em; }
${root} img { max-width: 100%; }
`;
}

/** What the PDF adds to the server's own styles; being later, these win. */
export function printCss(settings: PageSettings) {
  const { marginTop, marginRight, marginBottom, marginLeft } = settings;
  const font = DOCUMENT_FONTS[settings.fontFamily].stack;
  return `
@page {
  size: A4;
  margin: ${marginTop}mm ${marginRight}mm ${marginBottom}mm ${marginLeft}mm;
  @bottom-center { content: counter(page); font: 12pt ${font}; }
}
${documentCss("body", settings)}
body .pdf-caption-table { break-after: avoid; }
body .pdf-caption-figure { break-before: avoid; }
`;
}

/**
 * The sheet on screen. The margins are those of the paper, shrinking with a sheet narrower than it; on a
 * phone they give the room to the text.
 */
export function sheetCss(settings: PageSettings) {
  const { pageWidth, marginTop, marginRight, marginBottom, marginLeft } = settings;
  const side = (mm: number) => `min(${mm}mm, ${ofSheetWidth(mm)})`;
  const paper =
    pageWidth === "a4"
      ? `max-width: ${A4_MM.width}mm; min-height: min(${A4_MM.height}mm, ${ofSheetWidth(A4_MM.height)}); border-width: 1px;`
      : "";
  return `
.document-sheet { padding: ${side(marginTop)} ${side(marginRight)} ${side(marginBottom)} ${side(marginLeft)}; ${paper} }
@container (width < 32rem) { .document-sheet { padding: 16px 16px 16px 20px; min-height: 0; } }
${documentCss(".document-sheet", settings)}
/* the controls of a code block belong to the app, not to the text */
.document-sheet :is(figcaption, figcaption button, .slate-code_block [contenteditable="false"] button) { font-family: var(--font-mono); font-size: 12px; }
`;
}
