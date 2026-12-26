import { CaretDownIcon } from "@phosphor-icons/react";
import type { DocumentFont } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@duckutils/ui-kit/components/Tooltip";
import { useT } from "@/i18n";
import { DOCUMENT_FONTS } from "@/utilities/pageSettings";

interface FontMenuProps {
  value: DocumentFont;
  onChange: (value: DocumentFont) => void;
}

export function FontMenu({ value, onChange }: FontMenuProps) {
  const { t } = useT();
  const label = t("artifacts:pageSetup.font");

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`${label}: ${DOCUMENT_FONTS[value].label}`}
                  className="w-36 justify-between border-border"
                />
              }
            />
          }
        >
          <span className="truncate" style={{ fontFamily: DOCUMENT_FONTS[value].stack }}>
            {DOCUMENT_FONTS[value].label}
          </span>
          <CaretDownIcon aria-hidden />
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {Object.entries(DOCUMENT_FONTS).map(([font, { label: name, stack }]) => (
            <DropdownMenuRadioItem
              key={font}
              value={font}
              closeOnClick
              style={{ fontFamily: stack }}
            >
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
