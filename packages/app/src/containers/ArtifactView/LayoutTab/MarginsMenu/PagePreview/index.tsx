import { A4_MM, percent } from "@/utilities/pageSettings";
import type { Margins } from "../models";

interface PagePreviewProps {
  margins: Margins;
}

/** A small page with the text where these margins leave it. */
export function PagePreview({ margins }: PagePreviewProps) {
  return (
    <span aria-hidden className="relative h-11 w-8 shrink-0 border bg-background">
      <span
        className="absolute border border-dashed border-primary/50"
        style={{
          top: percent(margins.marginTop, A4_MM.height),
          bottom: percent(margins.marginBottom, A4_MM.height),
          left: percent(margins.marginLeft, A4_MM.width),
          right: percent(margins.marginRight, A4_MM.width),
          // lines of text
          backgroundImage:
            "repeating-linear-gradient(transparent 0 2px, var(--border) 2px 3px, transparent 3px 4px)",
        }}
      />
    </span>
  );
}
