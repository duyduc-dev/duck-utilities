import { Link } from "@tanstack/react-router";
import { ArrowsOutSimpleIcon, XIcon } from "@phosphor-icons/react";
import { Button, buttonVariants } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";

interface PanelActionsProps {
  artifactId: string;
  onClose?: () => void;
}

/** What the panel beside a chat adds: the full page, and closing. */
export function PanelActions({ artifactId, onClose }: PanelActionsProps) {
  const { t } = useT();

  return (
    <>
      <Link
        to="/artifacts/$id"
        params={{ id: artifactId }}
        aria-label={t("artifacts:openPage")}
        data-tour="fullScreen"
        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
      >
        <ArrowsOutSimpleIcon aria-hidden />
      </Link>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("common:actions.close")}
        onClick={onClose}
      >
        <XIcon aria-hidden />
      </Button>
    </>
  );
}
