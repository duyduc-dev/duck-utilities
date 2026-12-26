import { useId } from "react";
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Input } from "@duckutils/ui-kit/components/Input";
import { useT } from "@/i18n";

interface QuantityStepperProps {
  label: string;
  /** As typed: it can be empty or out of range for a moment. */
  value: string;
  max: number;
  onChange: (value: string) => void;
}

export function QuantityStepper({ label, value, max, onChange }: QuantityStepperProps) {
  const { t } = useT();
  const id = useId();
  const count = Number(value) || 0;

  function handleStep(step: number) {
    onChange(String(Math.min(max, Math.max(1, Math.trunc(count) + step))));
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t("admin:limits.fewer")}
          disabled={count <= 1}
          onClick={() => handleStep(-1)}
        >
          <MinusIcon aria-hidden />
        </Button>
        <Input
          id={id}
          type="number"
          required
          min={1}
          max={max}
          step={1}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode="numeric"
          // the browser's own arrows would push the number off centre; − and + do their work
          className="w-16 [appearance:textfield] text-center [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t("admin:limits.additional")}
          disabled={count >= max}
          onClick={() => handleStep(1)}
        >
          <PlusIcon aria-hidden />
        </Button>
      </div>
    </div>
  );
}
