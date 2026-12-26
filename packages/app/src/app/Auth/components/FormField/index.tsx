import type { ComponentProps } from "react";
import { Input } from "@duckutils/ui-kit/components/Input";
import { Label } from "@duckutils/ui-kit/components/Label";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface FormFieldProps extends Omit<ComponentProps<"input">, "onChange"> {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  onChange: (value: string) => void;
}

export function FormField({ name, label, hint, error, onChange, ...props }: FormFieldProps) {
  const { t } = useT();
  const errorId = `${name}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        className="h-9"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
      {hint ? <span className="text-muted-foreground">{hint}</span> : null}
      {error ? (
        <span id={errorId} role="alert" className="text-destructive">
          {messageText(error, t)}
        </span>
      ) : null}
    </div>
  );
}
