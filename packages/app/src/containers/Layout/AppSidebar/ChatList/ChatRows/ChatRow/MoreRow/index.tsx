import { SpinnerIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";

interface MoreRowProps {
  /** The next page could not be read. */
  failed: boolean;
  onMore: () => void;
}

/** After the last chat loaded: the next page is on its way, or can be asked for again. */
export function MoreRow({ failed, onMore }: MoreRowProps) {
  const { t } = useT();

  if (failed) {
    return (
      <Button variant="ghost" size="sm" className="w-full" onClick={onMore}>
        {t("chat:list.moreFailed")}
      </Button>
    );
  }

  return (
    <p role="status" className="flex h-8 items-center justify-center gap-2 text-muted-foreground">
      <SpinnerIcon aria-hidden className="size-3.5 animate-spin" />
      {t("chat:list.loadingMore")}
    </p>
  );
}
