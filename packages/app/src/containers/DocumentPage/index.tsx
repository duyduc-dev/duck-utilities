import type { ReactNode } from "react";
// captions are italic: without the face the browser would slant the upright one, unlike the PDF
import "@fontsource-variable/jetbrains-mono/wght-italic.css";
import type { PageSettings } from "@/api/artifacts/models";
import { sheetCss } from "@/utilities/pageSettings";
import { Ruler } from "./Ruler";

interface DocumentPageProps {
  settings: PageSettings;
  children: ReactNode;
}

/** A document as a sheet of paper on a desk, set as its PDF will be. The paper is white in both themes; what is around it follows the theme. */
export function DocumentPage({ settings, children }: DocumentPageProps) {
  return (
    <div className="@container relative isolate z-0 w-full px-3 pt-2 pb-6">
      <style>{sheetCss(settings)}</style>
      {settings.pageWidth === "a4" ? <Ruler settings={settings} /> : null}
      <div className="paper document-sheet mx-auto w-full border-border bg-background shadow-md ring-1 ring-foreground/5">
        {children}
      </div>
    </div>
  );
}
