import { Markdown } from "@/containers/Markdown";
import { cn } from "@/lib/utils";

/**
 * The text of a memory document. It can come from an import, so it gets no widgets and no way to send or
 * open anything; raw HTML is shown as written. A memory is written like a document: $...$ is math.
 */
export function MemoryText({ children, className }: { children: string; className?: string }) {
  return (
    // headings no larger than the title above them
    <Markdown inlineDollarMath className={cn("[&_h1]:text-title [&_h2]:text-title", className)}>
      {children}
    </Markdown>
  );
}
