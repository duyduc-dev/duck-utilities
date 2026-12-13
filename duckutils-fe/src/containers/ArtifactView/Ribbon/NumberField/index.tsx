import { useState, type ComponentProps } from "react";

interface NumberFieldProps extends Omit<
  ComponentProps<"input">,
  "type" | "value" | "onChange" | "onBlur" | "min" | "max"
> {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

/** A number that is taken as soon as it is within the limits; what is typed stays until the field is left. */
export function NumberField({ value, min, max, onChange, ...props }: NumberFieldProps) {
  const [typed, setTyped] = useState<string | null>(null);

  const handleChange = (text: string) => {
    setTyped(text);
    const number = text === "" ? Number.NaN : Number(text);
    if (number >= min && number <= max) onChange(number);
  };

  return (
    <input
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      value={typed ?? value}
      onChange={(event) => handleChange(event.target.value)}
      onBlur={() => setTyped(null)}
      {...props}
    />
  );
}
