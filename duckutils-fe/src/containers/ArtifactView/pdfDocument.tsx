import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import katexCss from "katex/dist/katex.min.css?inline";
import appFontCss from "@fontsource-variable/jetbrains-mono/wght.css?inline";
import appItalicCss from "@fontsource-variable/jetbrains-mono/wght-italic.css?inline";
import type { PageSettings } from "@/api/artifacts/models";
import { printCss } from "@/utilities/pageSettings";
import { Markdown } from "@/containers/Markdown";
import { queryClient } from "@/lib/queryClient";
import i18n from "@/i18n";

const IMAGE_WAIT_MS = 15_000;

// a line made only of dots (or similar) is a place to write the answer
const ANSWER_LINE = /^[\s.\u2026\u00b7_]{6,}$/;
const WORKSHEET_QUESTION_COUNT = 10;
const ANSWER_LINES_PER_QUESTION = 10;
const QUESTIONS_PER_PAGE = 2;

interface WorksheetQuestion {
  content: Node[];
  lines: HTMLParagraphElement[];
  hasNumber: boolean;
}

/** By stylesheet, the same with its fonts inside. */
const inlinedStyles = new Map<string, Promise<string>>();

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

function splitAnswerLines(paragraph: HTMLParagraphElement): HTMLParagraphElement[] {
  const fragments: Node[][] = [[]];
  for (const child of [...paragraph.childNodes]) {
    if (child instanceof HTMLBRElement) {
      fragments.push([]);
      continue;
    }

    const text = child.nodeType === Node.TEXT_NODE ? (child.textContent ?? "") : undefined;
    if (text?.includes("\n")) {
      const parts = text.split("\n");
      for (const [index, part] of parts.entries()) {
        if (part) fragments[fragments.length - 1].push(document.createTextNode(part));
        if (index < parts.length - 1) fragments.push([]);
      }
    } else {
      fragments[fragments.length - 1].push(child.cloneNode(true));
    }
  }

  return fragments
    .map((nodes) => {
      const line = document.createElement("p");
      line.className = "answer-line";
      line.append(...nodes);
      return line;
    })
    .filter((line) => ANSWER_LINE.test(line.textContent ?? ""));
}

/** Reflows the supplied ten-question worksheet into the same two-question A4 pages as the printable template. */
function layoutWorksheet(box: HTMLElement, title: string): void {
  const documentContent = box.firstElementChild as HTMLElement | null;
  if (!documentContent) return;

  const list = [...documentContent.querySelectorAll("ol")].find((candidate) => {
    const items = [...candidate.children];
    return (
      candidate.parentElement === documentContent &&
      items.length === WORKSHEET_QUESTION_COUNT &&
      items.every(
        (item) =>
          item.tagName === "LI" &&
          item.querySelectorAll("p.answer-line").length === ANSWER_LINES_PER_QUESTION,
      )
    );
  });
  const sourceElements = [...documentContent.children];
  const questionBlocks: WorksheetQuestion[] = [];
  let worksheetElements: Element[] = [];

  if (list) {
    worksheetElements = [list];
    for (const [index, item] of [...list.children].entries()) {
      const sourceItem = item.cloneNode(true) as HTMLLIElement;
      const lines = [...sourceItem.querySelectorAll<HTMLParagraphElement>("p.answer-line")];
      for (const line of lines) line.remove();
      const text = sourceItem.textContent ?? "";
      questionBlocks.push({
        content: [...sourceItem.childNodes].map((node) => node.cloneNode(true)),
        lines,
        hasNumber: new RegExp(`^\\s*${index + 1}[.)]\\s`).test(text),
      });
    }
  } else {
    const headings = sourceElements
      .map((element, index) => ({ element, index }))
      .filter(
        ({ element }) =>
          /^H[2-6]$/.test(element.tagName) && /^\s*\d{1,2}[.)]\s/.test(element.textContent ?? ""),
      );
    if (headings.length !== WORKSHEET_QUESTION_COUNT) return;

    for (const [index, heading] of headings.entries()) {
      const end = headings[index + 1]?.index ?? sourceElements.length;
      const blockElements = sourceElements.slice(heading.index, end);
      const lines = blockElements.flatMap((element) => [
        ...(element.matches("p.answer-line") ? [element as HTMLParagraphElement] : []),
        ...element.querySelectorAll<HTMLParagraphElement>("p.answer-line"),
      ]);
      if (lines.length !== ANSWER_LINES_PER_QUESTION) return;

      const contentElements = blockElements.filter(
        (element) => !lines.includes(element as HTMLParagraphElement),
      );
      worksheetElements.push(...blockElements);
      questionBlocks.push({
        content: contentElements.map((element) => element.cloneNode(true)),
        lines,
        hasNumber: true,
      });
    }
  }
  if (questionBlocks.length !== WORKSHEET_QUESTION_COUNT) return;

  const titleElement = documentContent.querySelector(":scope > h1");
  const subtitleElement = sourceElements.find((element) => element.tagName === "P");
  const permittedElements = new Set(
    [titleElement, subtitleElement, ...worksheetElements].filter((element): element is Element =>
      Boolean(element),
    ),
  );
  if (sourceElements.some((element) => !permittedElements.has(element))) return;

  const subtitle = subtitleElement?.textContent?.trim() || i18n.t("artifacts:worksheet.subtitle");
  const worksheet = document.createElement("div");
  worksheet.className = "pdf-worksheet";

  for (let start = 0; start < questionBlocks.length; start += QUESTIONS_PER_PAGE) {
    const pageNumber = start / QUESTIONS_PER_PAGE + 1;
    const page = document.createElement("main");
    page.className = "pdf-worksheet-page";

    const header = document.createElement("header");
    header.className = "pdf-worksheet-header";
    const heading = titleElement
      ? (titleElement.cloneNode(true) as HTMLHeadingElement)
      : document.createElement("h1");
    if (!titleElement) heading.textContent = title;
    const subheading = document.createElement("div");
    subheading.className = "pdf-worksheet-subtitle";
    subheading.textContent =
      pageNumber === 1
        ? `${i18n.t("artifacts:worksheet.name")}: __________________________________    ${i18n.t("artifacts:worksheet.date")}: __________________`
        : subtitle;
    header.append(heading, subheading);
    page.append(header);

    const questions = document.createElement("ol");
    questions.className = "pdf-worksheet-questions";
    for (let index = start; index < start + QUESTIONS_PER_PAGE; index += 1) {
      const sourceQuestion = questionBlocks[index];
      const question = document.createElement("li");
      question.className = "pdf-worksheet-question";

      const questionTitle = document.createElement("div");
      questionTitle.className = "pdf-worksheet-question-title";
      if (!sourceQuestion.hasNumber)
        questionTitle.append(document.createTextNode(`${index + 1}. `));
      questionTitle.append(...sourceQuestion.content.map((node) => node.cloneNode(true)));
      question.append(questionTitle);

      const lines = document.createElement("div");
      lines.className = "pdf-worksheet-lines";
      for (const line of sourceQuestion.lines) {
        const answerLine = line.cloneNode(true) as HTMLParagraphElement;
        answerLine.classList.add("answer-line");
        lines.append(answerLine);
      }
      question.append(lines);
      questions.append(question);
    }
    page.append(questions);

    const footer = document.createElement("footer");
    footer.className = "pdf-worksheet-footer";
    footer.textContent = i18n.t("artifacts:worksheet.page", {
      page: pageNumber,
      total: questionBlocks.length / QUESTIONS_PER_PAGE,
    });
    page.append(footer);
    worksheet.append(page);
  }

  box.replaceChildren(worksheet);
}

/** A font stylesheet with its fonts inside, because the server prints with no network. */
function withFontsInside(stylesheet: string): Promise<string> {
  const known = inlinedStyles.get(stylesheet);
  if (known) return known;

  const inlining = (async () => {
    // only the woff2 file of each font: it is all Chromium needs
    const css = stylesheet
      .replace(/,url\([^)]*\)\s*format\("woff"\)/g, "")
      .replace(/,url\([^)]*\)\s*format\("truetype"\)/g, "");
    const urls = [
      ...new Set(
        [...css.matchAll(/url\(([^)]+)\)/g)].map((match) => match[1].replace(/["']/g, "")),
      ),
    ];
    const inlined = new Map<string, string>();
    await Promise.all(
      urls.map(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`a font could not be read: ${response.status}`);
        inlined.set(url, await toDataUrl(await response.blob()));
      }),
    );
    return css.replace(
      /url\(([^)]+)\)/g,
      (_, url: string) => `url(${inlined.get(url.replace(/["']/g, "")) ?? url})`,
    );
  })();
  inlinedStyles.set(stylesheet, inlining);
  // a failure is not kept: the next try fetches again
  inlining.catch(() => inlinedStyles.delete(stylesheet));
  return inlining;
}

/** Draws the document in a hidden box, so its images load as they do on screen, and returns what was drawn. */
async function drawnDocument(markdown: string, title: string): Promise<string> {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;";
  document.body.appendChild(box);

  const root = createRoot(box);
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <Markdown inlineDollarMath captions className="document-body">
          {markdown}
        </Markdown>
      </QueryClientProvider>
    </StrictMode>,
  );

  try {
    // wait until every image has loaded (or failed)
    const started = Date.now();
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const loading = box.querySelector("[data-image-loading]");
      const unfinished = [...box.querySelectorAll("img")].some((image) => !image.complete);
      if (box.childElementCount > 0 && !loading && !unfinished) break;
      if (Date.now() - started > IMAGE_WAIT_MS) break;
    }

    // images are object URLs of this page, which the server cannot open: put them inside the HTML
    await Promise.all(
      [...box.querySelectorAll("img")].map(async (image) => {
        if (!image.src.startsWith("blob:")) return;
        image.src = await toDataUrl(await (await fetch(image.src)).blob());
      }),
    );
    box.querySelectorAll("button").forEach((button) => button.remove());

    // the server gives these lines room to write on, and keeps them with their question
    box.querySelectorAll("p").forEach((paragraph) => {
      if (!ANSWER_LINE.test(paragraph.textContent ?? "")) return;
      paragraph.replaceWith(...splitAnswerLines(paragraph));
    });

    // a worksheet replaces what was drawn, which React still has to take down: it is laid out on a copy
    const drawn = box.cloneNode(true) as HTMLElement;
    layoutWorksheet(drawn, title || i18n.t("artifacts:worksheet.title"));

    return drawn.innerHTML;
  } finally {
    root.unmount();
    box.remove();
  }
}

/**
 * A page with everything inside it (text, fonts, images, the page setup): the server opens it with no
 * network, after its own styles, which these override.
 */
export async function buildPdfHtml(
  title: string,
  markdown: string,
  settings: PageSettings,
): Promise<string> {
  const appFont = settings.fontFamily === "app" ? [appFontCss, appItalicCss] : [];
  const [body, ...fonts] = await Promise.all([
    drawnDocument(markdown, title),
    ...[katexCss, ...appFont].map(withFontsInside),
  ]);
  const safeTitle = title.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
  const titleHeading = /<h1(?:\s|>)/i.test(body) ? "" : `<h1>${safeTitle}</h1>`;
  // a worksheet has a layout of its own, made to fit two questions on each page
  const setup = body.includes('class="pdf-worksheet"')
    ? ""
    : `<style>${printCss(settings)}</style>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title><style>${fonts.join("\n")}</style>${setup}</head><body>${titleHeading}${body}</body></html>`;
}
