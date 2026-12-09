import { MoonIcon, SunIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import { useTheme } from "@/hooks/useTheme";

export function ThemeToggle() {
  const { isDark, toggleTheme } = useTheme();

  return (
    <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
      {isDark ? <MoonIcon /> : <SunIcon />}
    </Button>
  );
}
