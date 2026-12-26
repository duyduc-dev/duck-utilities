import { PaletteIcon } from "@phosphor-icons/react";
import { KEYS } from "platejs";
import { useEditorRef } from "platejs/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { BACKGROUND_COLORS, TEXT_COLORS, type Swatch } from "./constants";
import { useT } from "@/i18n";

function SwatchRow({
  title,
  swatches,
  onPick,
  highlight,
}: {
  title: string;
  swatches: Swatch[];
  onPick: (value: string | null) => void;
  highlight?: boolean;
}) {
  const { t } = useT();
  return (
    <section aria-label={title} className="flex items-center gap-1">
      <h3 className="w-20 shrink-0 px-1 text-[11px] font-medium text-muted-foreground">{title}</h3>
      <div className="flex gap-1">
        {swatches.map((swatch) => (
          <button
            key={swatch.name}
            type="button"
            aria-label={`${title}: ${t(`editor:color.${swatch.name}`)}`}
            title={t(`editor:color.${swatch.name}`)}
            // the selection stays where it is
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(swatch.value)}
            className="flex size-6 items-center justify-center rounded-md border border-border text-xs font-medium outline-none hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring"
            style={
              highlight
                ? { backgroundColor: swatch.value ?? undefined }
                : { color: swatch.value ?? undefined }
            }
          >
            A
          </button>
        ))}
      </div>
    </section>
  );
}

interface ColorButtonProps {
  open: boolean;
  onToggle: () => void;
}

/** The button of the toolbar that shows the colours. */
export function ColorButton({ open, onToggle }: ColorButtonProps) {
  const { t } = useT();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={t("editor:format.colours")}
      aria-expanded={open}
      className={open ? "bg-accent text-accent-foreground" : undefined}
      // the selection stays where it is
      onMouseDown={(event) => event.preventDefault()}
      onClick={onToggle}
    >
      <PaletteIcon aria-hidden />
    </Button>
  );
}

/** Text and highlight colours for the selected text, set as marks on it. It is a row of the toolbar. */
export function ColorPanel() {
  const { t } = useT();
  const editor = useEditorRef();

  function apply(mark: string, value: string | null) {
    if (value) editor.tf.addMarks({ [mark]: value });
    else editor.tf.removeMarks(mark);
  }

  return (
    <div className="flex flex-col gap-1.5 border-t p-1.5 pt-2">
      <SwatchRow
        title={t("editor:format.textColour")}
        swatches={TEXT_COLORS}
        onPick={(value) => apply(KEYS.color, value)}
      />
      <SwatchRow
        title={t("editor:format.highlight")}
        swatches={BACKGROUND_COLORS}
        highlight
        onPick={(value) => apply(KEYS.backgroundColor, value)}
      />
    </div>
  );
}
