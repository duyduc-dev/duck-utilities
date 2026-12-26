import { CaretDownIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { useT } from "@/i18n";
import { FONT_SIZE } from "@/utilities/pageSettings";
import { NumberField } from "@/containers/ArtifactView/Ribbon/NumberField";

const COMMON_SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32];

interface SizeSelectProps {
  value: number;
  onChange: (value: number) => void;
}

/** The size of the body text in points: typed, or one of the usual ones. */
export function SizeSelect({ value, onChange }: SizeSelectProps) {
  const { t } = useT();

  return (
    <div className="flex h-7 shrink-0 items-center rounded-lg border focus-within:border-ring">
      <NumberField
        aria-label={t("artifacts:pageSetup.size")}
        value={value}
        {...FONT_SIZE}
        step={1}
        onChange={(size) => onChange(Math.round(size))}
        className="w-8 [appearance:textfield] bg-transparent pl-2 text-xs outline-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon-xs" aria-label={t("artifacts:ribbon.sizes")} />
          }
        >
          <CaretDownIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-20 min-w-20">
          <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
            {COMMON_SIZES.map((size) => (
              <DropdownMenuRadioItem key={size} value={size} closeOnClick className="py-1">
                {size}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
