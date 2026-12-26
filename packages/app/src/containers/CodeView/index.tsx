import { lazy, Suspense } from "react";
import { codeHighlightClasses } from "@/utilities/codeHighlight";
import { cn } from "@duckutils/ui-kit/lib/utils";

interface CodeViewProps {
  code: string;
  /** A language's name or file ending; one that is not known is left uncoloured. */
  language: string | undefined;
  className?: string;
}

// the grammars are loaded once there is code to show
const Highlighted = lazy(() => import("./Highlighted"));

/** Code in the colours of its language. */
export function CodeView({ code, language, className }: CodeViewProps) {
  return (
    <pre className={cn("m-0", codeHighlightClasses, className)}>
      <code>
        <Suspense fallback={code}>
          <Highlighted code={code} language={language?.toLowerCase()} />
        </Suspense>
      </code>
    </pre>
  );
}
