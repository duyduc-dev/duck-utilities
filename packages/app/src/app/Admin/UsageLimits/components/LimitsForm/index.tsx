import { useState, type ReactNode, type SubmitEvent } from "react";
import type { TokenLimits } from "@/api/admin/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Input } from "@duckutils/ui-kit/components/Input";
import { useT } from "@/i18n";
import { parseLimit } from "@/app/Admin/UsageLimits/service";

interface LimitsFormProps {
  initial: TokenLimits;
  saving: boolean;
  onSave: (limits: TokenLimits) => void;
  /** More actions, beside Save. */
  children?: ReactNode;
}

const FIELDS = ["sessionTokenLimit", "weeklyTokenLimit"] as const;

export function LimitsForm({ initial, saving, onSave, children }: LimitsFormProps) {
  const { t } = useT();
  const [values, setValues] = useState(() => ({
    sessionTokenLimit: initial.sessionTokenLimit?.toString() ?? "",
    weeklyTokenLimit: initial.weeklyTokenLimit?.toString() ?? "",
  }));

  // the browser refuses what is not a whole number of tokens before this is called
  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    onSave({
      sessionTokenLimit: parseLimit(values.sessionTokenLimit),
      weeklyTokenLimit: parseLimit(values.weeklyTokenLimit),
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
      {FIELDS.map((name) => (
        <label key={name} className="flex flex-col gap-1">
          <span className="font-medium">{t(`admin:limits.${name}`)}</span>
          <Input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            placeholder={t("admin:limits.unlimited")}
            value={values[name]}
            onChange={(event) => setValues({ ...values, [name]: event.target.value })}
            className="w-44"
          />
        </label>
      ))}
      <Button type="submit" disabled={saving}>
        {t("admin:limits.save")}
      </Button>
      {children}
    </form>
  );
}
