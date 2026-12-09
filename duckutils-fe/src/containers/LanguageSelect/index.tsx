interface LanguageSelectProps {
  label: string;
  value: string;
  options: { code: string; label: string }[];
  onChange: (code: string) => void;
}

export function LanguageSelect({ label, value, options, onChange }: LanguageSelectProps) {
  return (
    <label className="flex flex-col gap-1.5">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full rounded-lg border border-input bg-background px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
      >
        {options.map((option) => (
          <option key={option.code} value={option.code}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
