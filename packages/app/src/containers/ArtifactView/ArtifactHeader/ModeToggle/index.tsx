import {
  SEGMENTED_LIST,
  SEGMENTED_TAB,
  SEGMENTED_TAB_ACTIVE,
} from "@duckutils/ui-kit/components/Tabs/segmented";
import { MODES } from "@/containers/ArtifactView/constants";
import type { ArtifactMode } from "@/containers/ArtifactView/models";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";

interface ModeToggleProps {
  mode: ArtifactMode;
  onModeChange: (mode: ArtifactMode) => void;
}

/** Viewing or editing: the same segmented glass pill as the tabs of the admin pages, a little smaller. */
export function ModeToggle({ mode, onModeChange }: ModeToggleProps) {
  const { t } = useT();

  return (
    <div
      role="group"
      data-tour="mode"
      aria-label={t("artifacts:mode.label")}
      className={cn(SEGMENTED_LIST, "mr-1 rounded-2xl p-0.5")}
    >
      {MODES.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={mode === item}
          onClick={() => onModeChange(item)}
          className={cn(SEGMENTED_TAB, "py-1 text-xs", mode === item && SEGMENTED_TAB_ACTIVE)}
        >
          {t(`artifacts:mode.${item}`)}
        </button>
      ))}
    </div>
  );
}
