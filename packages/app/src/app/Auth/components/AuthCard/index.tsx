import type { FormEvent, ReactNode } from "react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Card, CardContent } from "@duckutils/ui-kit/components/Card";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface AuthCardProps {
  title: string;
  description: string;
  submitLabel: string;
  pending: boolean;
  serverError: string;
  onSubmit: (event: FormEvent) => void;
  /** Another way to sign in, shown under the form after an "or" divider. */
  alternative?: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}

export function AuthCard({
  title,
  description,
  submitLabel,
  pending,
  serverError,
  onSubmit,
  alternative,
  footer,
  children,
}: AuthCardProps) {
  const { t } = useT();

  return (
    <Card className="glass-strong w-full max-w-[380px] rounded-3xl py-6">
      <CardContent className="flex flex-col gap-5 px-6">
        <div>
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="mt-1 text-muted-foreground">{description}</p>
        </div>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3.5">
          {serverError ? (
            <div
              role="alert"
              className="rounded-xl border border-destructive px-3 py-2 text-destructive"
            >
              {messageText(serverError, t)}
            </div>
          ) : null}
          {children}
          <Button type="submit" size="lg" disabled={pending}>
            {submitLabel}
          </Button>
        </form>
        {alternative ? (
          <>
            <div role="separator" className="flex items-center gap-3 text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              {t("auth:or")}
              <span className="h-px flex-1 bg-border" />
            </div>
            {alternative}
          </>
        ) : null}
        <p className="text-center text-muted-foreground">{footer}</p>
      </CardContent>
    </Card>
  );
}
