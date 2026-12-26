import { Button } from "@duckutils/ui-kit/components/Button";

interface ChoiceProps<T extends string> {
  label: string;
  value: string;
  options: { value: T; text: string }[];
  onChange: (value: T) => void;
}

/** One of a few, all on show. */
export function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-muted p-0.5">
      {options.map((option) => (
        <Button
          key={option.value}
          size="sm"
          variant={value === option.value ? "outline" : "ghost"}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.text}
        </Button>
      ))}
    </div>
  );
}
