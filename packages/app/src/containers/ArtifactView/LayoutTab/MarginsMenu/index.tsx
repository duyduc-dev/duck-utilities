import { CaretDownIcon, FrameCornersIcon } from "@phosphor-icons/react";
import type { PageSettings } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@duckutils/ui-kit/components/Popover";
import { useT } from "@/i18n";
import { PRESETS, SIDES } from "./constants";
import { CustomMargins } from "./CustomMargins";
import { PresetList } from "./PresetList";

interface MarginsMenuProps {
  settings: PageSettings;
  onChange: (change: Partial<PageSettings>) => void;
}

export function MarginsMenu({ settings, onChange }: MarginsMenuProps) {
  const { t } = useT();
  const label = t("artifacts:ribbon.margins");
  const chosen = PRESETS.find(({ margins }) =>
    SIDES.every(([side]) => margins[side] === settings[side]),
  );

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            className="h-12 flex-col gap-0.5 px-3 max-sm:h-8 max-sm:flex-row"
          />
        }
      >
        <FrameCornersIcon aria-hidden />
        <span className="flex items-center gap-1">
          {label}
          <CaretDownIcon aria-hidden className="size-3!" />
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        className="flex max-h-[70dvh] w-64 flex-col gap-1 overflow-y-auto p-1.5"
      >
        <PresetList chosen={chosen} onSelect={onChange} />
        <CustomMargins settings={settings} custom={!chosen} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}
