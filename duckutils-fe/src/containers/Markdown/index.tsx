import "katex/dist/katex.min.css";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { CodeBlock } from "./CodeBlock";
import { withMathDelimiters } from "./service";
import type { MarkdownFile } from "./models";

interface MarkdownProps {
  children: string;
  /** Without it, a code block has no Open button. */
  onOpenFile?: (file: MarkdownFile) => void;
}

export function Markdown({ children, onOpenFile }: MarkdownProps) {
  const components: Components = {
    pre: ({ children: block }) => <>{block}</>,
    code: ({ className, children: code }) => {
      const text = String(code).replace(/\n$/, "");
      if (!/language-/.test(className ?? "") && !text.includes("\n")) {
        return <code className="rounded bg-muted px-1 py-0.5">{code}</code>;
      }
      return (
        <CodeBlock
          code={text}
          language={/language-(\S+)/.exec(className ?? "")?.[1]}
          onOpen={onOpenFile}
        />
      );
    },
    a: ({ children: label, href }) => (
      <a href={href} target="_blank" rel="noreferrer" className="underline">
        {label}
      </a>
    ),
    table: ({ children: rows }) => (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">{rows}</table>
      </div>
    ),
  };

  return (
    <div className="flex flex-col gap-3 leading-relaxed wrap-anywhere [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown
        // a single $ stays text, so prices like "$5 and $10" are not read as math
        remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {withMathDelimiters(children)}
      </ReactMarkdown>
    </div>
  );
}
