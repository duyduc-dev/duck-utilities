import type { PageSettings } from "@/api/artifacts/models";
import { A4_MM, percent } from "@/utilities/pageSettings";

const CENTIMETRES = Array.from({ length: A4_MM.width / 10 - 1 }, (_, index) => index + 1);

interface RulerProps {
  settings: PageSettings;
}

/** The width of the page in centimetres, with the margins shaded. Not on a phone, where they are not kept. */
export function Ruler({ settings }: RulerProps) {
  return (
    <div
      aria-hidden
      data-ruler
      className="relative mx-auto mb-1 h-4 w-full max-w-[210mm] overflow-hidden bg-background text-[9px] text-muted-foreground select-none @max-[32rem]:hidden dark:bg-card"
    >
      <div
        className="absolute inset-y-0 left-0 bg-foreground/15"
        style={{ width: percent(settings.marginLeft, A4_MM.width) }}
      />
      <div
        className="absolute inset-y-0 right-0 bg-foreground/15"
        style={{ width: percent(settings.marginRight, A4_MM.width) }}
      />
      {CENTIMETRES.map((cm) => (
        <span
          key={cm}
          className="absolute top-1/2 -translate-1/2 leading-none"
          style={{ left: percent(cm * 10, A4_MM.width) }}
        >
          {cm}
        </span>
      ))}
    </div>
  );
}
