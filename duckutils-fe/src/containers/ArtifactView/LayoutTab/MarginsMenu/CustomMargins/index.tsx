import { CheckIcon } from "@phosphor-icons/react";
import type { PageSettings } from "@/api/artifacts/models";
import { NumberField } from "@/containers/ArtifactView/Ribbon/NumberField";
import { useT } from "@/i18n";
import { MARGIN_MM } from "@/utilities/pageSettings";
import { SIDES } from "../constants";
import { PagePreview } from "../PagePreview";

interface CustomMarginsProps {
  settings: PageSettings;
  /** The margins are those of no preset. */
  custom: boolean;
  onChange: (change: Partial<PageSettings>) => void;
}

/** The four margins, typed in centimetres. */
export function CustomMargins({ settings, custom, onChange }: CustomMarginsProps) {
  const { t } = useT();

  return (
    <fieldset className="flex flex-col gap-1.5 border-t px-1.5 pt-1.5">
      <legend className="sr-only">{t("artifacts:ribbon.marginCustom")}</legend>
      <span aria-hidden className="flex items-center justify-between text-xs font-medium">
        {t("artifacts:ribbon.marginCustom")}
        {custom ? <CheckIcon /> : null}
      </span>
      <div className="flex items-center gap-2">
        <PagePreview margins={settings} />
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5">
          {SIDES.map(([side, name]) => (
            <label key={side} className="flex flex-col text-xs text-muted-foreground">
              {t(name)}
              <NumberField
                value={settings[side] / 10}
                min={MARGIN_MM.min / 10}
                max={MARGIN_MM.max / 10}
                step={0.1}
                onChange={(cm) => onChange({ [side]: Math.round(cm * 100) / 10 })}
                className="h-7 w-full rounded-lg border bg-background px-2 text-foreground outline-none focus-visible:border-ring"
              />
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
