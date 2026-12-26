import type { PageSettings } from "@/api/artifacts/models";
import { A4_MM, percent } from "@/utilities/pageSettings";

const CENTIMETRES = Array.from({ length: A4_MM.width / 10 - 1 }, (_, index) => index + 1);

interface RulerProps {
  settings: PageSettings;
}

/** The width of the page in centimetres, with the margins marked. Not on a phone, where they are not kept. */
export function Ruler({ settings }: RulerProps) {
  return (
    <div
      aria-hidden
      data-ruler
      className="relative mx-auto mb-1 h-5 w-full max-w-[210mm] overflow-hidden rounded-lg border border-edge bg-glass-strong text-[9px] text-muted-foreground select-none @max-[32rem]:hidden"
    >
      {/* the margins are two thin marks, not shaded boxes, so the numbers stay on a plain track */}
      <div
        className="absolute inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-ink/40"
        style={{ left: percent(settings.marginLeft, A4_MM.width) }}
      />
      <div
        className="absolute inset-y-1 w-0.5 translate-x-1/2 rounded-full bg-ink/40"
        style={{ right: percent(settings.marginRight, A4_MM.width) }}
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
