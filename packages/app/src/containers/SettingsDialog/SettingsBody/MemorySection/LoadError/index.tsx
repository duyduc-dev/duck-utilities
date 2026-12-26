import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { ApiError } from "@/lib/http";
import { memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useT();
  // refused for good: an admin signed in as someone may not see that person's memory
  if (error instanceof ApiError && error.httpStatus === 403) {
    return (
      <p role="alert" className="py-4 text-muted-foreground">
        {t("settings:memory.forbidden")}
      </p>
    );
  }

  return (
    <div role="alert" className="flex items-center justify-between gap-2 py-4">
      <span className="text-destructive">{messageText(memoryError(error), t)}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("common:actions.tryAgain")}
      </Button>
    </div>
  );
}
