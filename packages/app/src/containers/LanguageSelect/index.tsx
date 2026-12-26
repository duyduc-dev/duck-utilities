import { useId } from "react";
import { OptionSelect } from "@/containers/OptionSelect";
interface LanguageSelectProps {
  label: string;
  value: string;
  options: { code: string; label: string }[];
  onChange: (code: string) => void;
}

export function LanguageSelect({ label, value, options, onChange }: LanguageSelectProps) {
  const id = useId();

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id}>{label}</label>
      <OptionSelect
        id={id}
        value={value}
        options={options.map((option) => ({ value: option.code, label: option.label }))}
        onChange={onChange}
        className="w-full"
      />
    </div>
  );
}
