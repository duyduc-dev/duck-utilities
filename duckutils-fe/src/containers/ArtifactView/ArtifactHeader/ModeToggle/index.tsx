import { Button } from "@/components/Button";
import { MODES } from "@/containers/ArtifactView/constants";
import type { ArtifactMode } from "@/containers/ArtifactView/models";
import { useT } from "@/i18n";

interface ModeToggleProps {
  mode: ArtifactMode;
  onModeChange: (mode: ArtifactMode) => void;
}

export function ModeToggle({ mode, onModeChange }: ModeToggleProps) {
  const { t } = useT();

  return (
    <div
      role="group"
      data-tour="mode"
      aria-label={t("artifacts:mode.label")}
      className="mr-1 flex rounded-lg bg-muted p-0.5"
    >
      {MODES.map((item) => (
        <Button
          key={item}
          size="xs"
          variant={mode === item ? "outline" : "ghost"}
          aria-pressed={mode === item}
          onClick={() => onModeChange(item)}
        >
          {t(`artifacts:mode.${item}`)}
        </Button>
      ))}
    </div>
  );
}
