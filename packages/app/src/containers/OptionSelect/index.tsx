import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@duckutils/ui-kit/components/Select";
import { cn } from "@duckutils/ui-kit/lib/utils";

interface OptionSelectProps<Value extends string> {
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
  id?: string;
  /** The name read out, where no visible label points at it. */
  label?: string;
  className?: string;
}

/** A choice of one from a short list. */
export function OptionSelect<Value extends string>({
  value,
  options,
  onChange,
  id,
  label,
  className,
}: OptionSelectProps<Value>) {
  function handleChange(next: Value | null) {
    if (next !== null) onChange(next);
  }

  return (
    <Select value={value} items={options} onValueChange={handleChange}>
      <SelectTrigger id={id} aria-label={label} className={cn("min-w-36", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
