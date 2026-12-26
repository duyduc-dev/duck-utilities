import type { ChangeEvent } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useT } from "@/i18n";

interface ChatSearchProps {
  value: string;
  onChange: (value: string) => void;
}

export function ChatSearch({ value, onChange }: ChatSearchProps) {
  const { t } = useT();

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value);
  }

  return (
    <label className="mt-2 flex h-8 items-center gap-2 rounded-lg border bg-background px-2">
      <MagnifyingGlassIcon aria-hidden className="size-3.5 shrink-0" />
      <input
        type="search"
        aria-label={t("chat:list.search")}
        placeholder={t("chat:list.search")}
        value={value}
        onChange={handleChange}
        className="min-w-0 flex-1 bg-transparent text-xs outline-none"
      />
    </label>
  );
}
