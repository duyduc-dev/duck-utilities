import type { ChangeEvent, KeyboardEvent } from "react";
import { useT } from "@/i18n";

interface ChatRenameInputProps {
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent) => void;
  onBlur: () => void;
}

export function ChatRenameInput({ value, onChange, onKeyDown, onBlur }: ChatRenameInputProps) {
  const { t } = useT();

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value);
  }

  return (
    <input
      aria-label={t("chat:list.title")}
      autoFocus
      value={value}
      maxLength={200}
      onChange={handleChange}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className="h-8 w-full rounded-lg border bg-background px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring"
    />
  );
}
