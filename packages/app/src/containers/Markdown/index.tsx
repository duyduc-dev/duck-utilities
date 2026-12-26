import "katex/dist/katex.min.css";
import { createContext, use } from "react";
import ReactMarkdown, {
  defaultUrlTransform,
  type Components,
  type ExtraProps,
} from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { assetIdOf } from "@/utilities/artifactAssets";
import { CodeBlock } from "./CodeBlock";
import { MarkdownImage } from "./MarkdownImage";
import { escapeCurrencyDollars, isFenceClosed, withMathDelimiters } from "./service";
import type { MarkdownFile, RehypePlugins } from "./models";
import { WidgetBlock } from "./WidgetBlock";
import { widgetAnchors } from "./rehypeWidgetAnchors";
import { rehypeCaptions } from "./rehypeCaptions";

interface MarkdownProps {
  children: string;
  /** Without it, a code block has no Open button. */
  onOpenFile?: (file: MarkdownFile) => void;
  /** Extra classes on the wrapper; they win over the defaults. */
  className?: string;
  /** The text is a document: its table and figure captions are marked. */
  captions?: boolean;
  /** Run ```html-widget blocks as live widgets. Off, they are listed like any other code. */
  widgets?: boolean;
  /** The text is still arriving. */
  streaming?: boolean;
  /** A widget sends the user's choice as their next message. Without it, widgets cannot send. */
  onWidgetSend?: (text: string) => void;
}

interface RenderContext {
  /** The text given to ReactMarkdown, which the node positions point into. */
  source: string;
  onOpenFile?: (file: MarkdownFile) => void;
  widgets: boolean;
  streaming: boolean;
  onWidgetSend?: (text: string) => void;
}

const MarkdownContext = createContext<RenderContext>({
  source: "",
  widgets: false,
  streaming: false,
});

// The renderers are defined once, not per render: a new function is a new component type to React, which would
// remount every block on each streamed piece of text and reload the widgets.
function Code({ className, children, node }: React.ComponentProps<"code"> & ExtraProps) {
  const { source, onOpenFile, widgets, streaming, onWidgetSend } = use(MarkdownContext);
  const text = String(children ?? "").replace(/\n$/, "");
  const language = /language-(\S+)/.exec(className ?? "")?.[1];
  if (!/language-/.test(className ?? "") && !text.includes("\n")) {
    return (
      <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.875em]">{children}</code>
    );
  }
  if (widgets && language === "html-widget") {
    const { start, end } = node?.position ?? {};
    const closed = isFenceClosed(source.slice(start?.offset, end?.offset));
    // a finished reply that never closed the fence was cut off: list it, do not run it
    if (closed || streaming)
      return <WidgetBlock code={text} pending={!closed} onSend={onWidgetSend} />;
  }
  return <CodeBlock code={text} language={language} onOpen={onOpenFile} />;
}

const components: Components = {
  pre: ({ children }) => <>{children}</>,
  code: Code,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer" className="underline">
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-xl border border-edge">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  img: ({ src, alt }) => (
    <MarkdownImage src={typeof src === "string" ? src : undefined} alt={alt} />
  ),
};

export function Markdown({
  children,
  onOpenFile,
  className,
  captions = false,
  widgets = false,
  streaming = false,
  onWidgetSend,
}: MarkdownProps) {
  // $...$ is inline math; a dollar that cannot be math stays text, so "$5 and $10" is not a formula
  const source = withMathDelimiters(escapeCurrencyDollars(children));

  // widgetAnchors adds to these while rendering, so widgets need a copy of their own
  const renderers = widgets ? { ...components } : components;

  const rehypePlugins: RehypePlugins = [
    // a formula cut off mid-reply is shown as written, not as a red error
    [rehypeKatex, { errorColor: "currentColor" }],
  ];
  if (captions) rehypePlugins.push(rehypeCaptions);
  if (widgets) rehypePlugins.push([widgetAnchors, { source, components: renderers }]);

  return (
    <div
      className={cn(
        "flex flex-col gap-3 leading-relaxed wrap-anywhere [&_blockquote]:border-l-2 [&_blockquote]:border-edge [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_td]:border-t [&_td]:border-edge [&_td]:px-3 [&_td]:py-2 [&_th]:bg-muted [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-medium [&_ul]:list-disc [&_ul]:pl-5",
        className,
      )}
    >
      <MarkdownContext value={{ source, onOpenFile, widgets, streaming, onWidgetSend }}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={rehypePlugins}
          components={renderers}
          // the images of a document are written asset:{id}; every other address is checked as usual
          urlTransform={(url) => (assetIdOf(url) ? url : defaultUrlTransform(url))}
        >
          {source}
        </ReactMarkdown>
      </MarkdownContext>
    </div>
  );
}
