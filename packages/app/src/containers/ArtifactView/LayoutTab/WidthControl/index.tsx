import type { PageSettings } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@duckutils/ui-kit/components/Tooltip";
import { useT } from "@/i18n";

const WIDTHS = ["a4", "auto"] as const;

interface WidthControlProps {
  value: PageSettings["pageWidth"];
  onChange: (value: PageSettings["pageWidth"]) => void;
}

/** A4 or the width there is; only the screen changes with it. */
export function WidthControl({ value, onChange }: WidthControlProps) {
  const { t } = useT();

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            role="group"
            aria-label={t("artifacts:pageSetup.width")}
            className="flex shrink-0 rounded-lg bg-muted p-0.5"
          />
        }
      >
        {WIDTHS.map((width) => (
          <Button
            key={width}
            size="xs"
            variant={value === width ? "outline" : "ghost"}
            aria-pressed={value === width}
            onClick={() => onChange(width)}
          >
            {width === "a4" ? "A4" : t("artifacts:pageSetup.auto")}
          </Button>
        ))}
      </TooltipTrigger>
      <TooltipContent side="bottom">{t("artifacts:pageSetup.paper")}</TooltipContent>
    </Tooltip>
  );
}
