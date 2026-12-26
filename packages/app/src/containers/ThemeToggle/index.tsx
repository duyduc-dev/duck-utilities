import { MoonIcon, SunIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useTheme } from "@duckutils/ui-kit/hooks/useTheme";
import { useT } from "@/i18n";

export function ThemeToggle() {
  const { isDark, toggleTheme } = useTheme();
  const { t } = useT();

  return (
    <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={t("common:theme.toggle")}>
      {isDark ? <MoonIcon /> : <SunIcon />}
    </Button>
  );
}
