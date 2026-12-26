import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";

interface ComposerErrorProps {
  message: string;
  /** Offered when trying again can help. */
  onRetry?: () => void;
}

export function ComposerError({ message, onRetry }: ComposerErrorProps) {
  const { t } = useT();
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-2 rounded-lg border border-destructive px-2.5 py-2 text-destructive"
    >
      {message}
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("common:actions.retry")}
        </Button>
      ) : null}
    </div>
  );
}
