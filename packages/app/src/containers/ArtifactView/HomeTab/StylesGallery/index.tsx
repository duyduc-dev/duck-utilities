import { useT } from "@/i18n";
import type { TextKey } from "@/i18n/models";
import { cn } from "@duckutils/ui-kit/lib/utils";

const STYLES: { type: string; labelKey: TextKey; sample: string }[] = [
  { type: "p", labelKey: "artifacts:ribbon.normal", sample: "text-xs" },
  { type: "h1", labelKey: "editor:blocks.heading_1", sample: "text-base font-bold" },
  { type: "h2", labelKey: "editor:blocks.heading_2", sample: "text-title font-bold" },
  { type: "h3", labelKey: "editor:blocks.heading_3", sample: "text-[13px] font-semibold" },
  { type: "h4", labelKey: "editor:blocks.heading_4", sample: "text-xs font-semibold" },
];

/** Letters to show a style with, not words to translate. */
const SAMPLE = "AaBb"; // i18n-ignore

interface StylesGalleryProps {
  /** The style of the block the cursor is in; nothing while the document is only read. */
  active: string | undefined;
  /** Without it the tiles are disabled. */
  onSelect?: (type: string) => void;
}

/** The paragraph styles as tiles that show what each looks like. */
export function StylesGallery({ active, onSelect }: StylesGalleryProps) {
  const { t } = useT();

  return (
    <div className="flex gap-1">
      {STYLES.map(({ type, labelKey, sample }) => (
        <button
          key={type}
          type="button"
          disabled={!onSelect}
          aria-pressed={active === type}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onSelect?.(type)}
          className={cn(
            "flex h-12 w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-edge bg-card outline-none hover:bg-accent focus-visible:border-ring disabled:pointer-events-none disabled:opacity-50 max-sm:h-8 max-sm:w-14",
            active === type && "border-ink bg-card ring-1 ring-ink",
          )}
        >
          <span aria-hidden className={cn("leading-none max-sm:hidden", sample)}>
            {SAMPLE}
          </span>
          <span className="max-w-full truncate px-1 text-[10px]">{t(labelKey)}</span>
        </button>
      ))}
    </div>
  );
}
