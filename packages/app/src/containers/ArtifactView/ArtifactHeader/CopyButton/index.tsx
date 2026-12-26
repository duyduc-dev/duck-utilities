import type { ReactNode } from "react";
import { CheckIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";

interface CopyButtonProps {
  copied: boolean;
  label: string;
  icon: ReactNode;
  /** What the guided tour calls the button. */
  tour: string;
  onClick: () => void;
}

export function CopyButton({ copied, label, icon, tour, onClick }: CopyButtonProps) {
  const { t } = useT();

  return (
    <Button variant="ghost" size="sm" data-tour={tour} onClick={onClick}>
      {copied ? <CheckIcon aria-hidden /> : icon}
      <span className="@max-2xl:sr-only">{copied ? t("common:actions.copied") : label}</span>
    </Button>
  );
}
