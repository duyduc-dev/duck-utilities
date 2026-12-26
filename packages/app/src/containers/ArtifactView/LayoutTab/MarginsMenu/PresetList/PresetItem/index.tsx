import { CheckIcon } from "@phosphor-icons/react";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { SIDES } from "@/containers/ArtifactView/LayoutTab/MarginsMenu/constants";
import type { MarginPreset, Margins } from "@/containers/ArtifactView/LayoutTab/MarginsMenu/models";
import { PagePreview } from "@/containers/ArtifactView/LayoutTab/MarginsMenu/PagePreview";

interface PresetItemProps {
  preset: MarginPreset;
  chosen: boolean;
  onSelect: (margins: Margins) => void;
}

export function PresetItem({ preset, chosen, onSelect }: PresetItemProps) {
  const { t } = useT();

  function handleClick() {
    onSelect(preset.margins);
  }

  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={handleClick}
      className={cn(
        "flex items-center gap-2 rounded-md p-1.5 text-left text-xs outline-none hover:bg-muted focus-visible:bg-muted",
        chosen && "bg-muted",
      )}
    >
      <PagePreview margins={preset.margins} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{t(preset.labelKey)}</span>
        <span className="text-muted-foreground">
          {SIDES.map(([side, name]) => `${t(name)} ${preset.margins[side] / 10}`).join(" · ")}
        </span>
      </span>
      {chosen ? <CheckIcon aria-hidden className="shrink-0" /> : null}
    </button>
  );
}
