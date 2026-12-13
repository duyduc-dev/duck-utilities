import { Button } from "@/components/Button";

interface ComposerErrorProps {
  message: string;
  /** Offered when trying again can help. */
  onRetry?: () => void;
}

export function ComposerError({ message, onRetry }: ComposerErrorProps) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-2 rounded-lg border border-destructive px-2.5 py-2 text-destructive"
    >
      {message}
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
