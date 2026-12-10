import type { FormEvent, ReactNode } from "react";
import { Button } from "@/components/Button";
import { Card, CardContent } from "@/components/Card";

interface AuthCardProps {
  title: string;
  description: string;
  submitLabel: string;
  pending: boolean;
  serverError: string;
  onSubmit: (event: FormEvent) => void;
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
  footer,
  children,
}: AuthCardProps) {
  return (
    <Card className="w-full max-w-[380px] py-6">
      <CardContent className="flex flex-col gap-5 px-6">
        <div>
          <h1 className="text-xl font-bold">{title}</h1>
          <p className="mt-1 text-muted-foreground">{description}</p>
        </div>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3.5">
          {serverError ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive px-2.5 py-2 text-destructive"
            >
              {serverError}
            </div>
          ) : null}
          {children}
          <Button type="submit" size="lg" disabled={pending}>
            {submitLabel}
          </Button>
        </form>
        <p className="text-center text-muted-foreground">{footer}</p>
      </CardContent>
    </Card>
  );
}
