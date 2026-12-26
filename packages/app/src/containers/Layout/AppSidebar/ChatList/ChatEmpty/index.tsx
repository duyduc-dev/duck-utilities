import { useT } from "@/i18n";

interface ChatEmptyProps {
  /** Nothing matches the search, rather than there being no chat at all. */
  searching: boolean;
  onImport: () => void;
}

export function ChatEmpty({ searching, onImport }: ChatEmptyProps) {
  const { t } = useT();

  return (
    <p className="mt-2 rounded-xl border border-dashed px-3 py-6 text-center text-muted-foreground">
      {searching ? t("chat:list.noMatch") : t("chat:list.empty")}
      {searching ? null : (
        <button
          type="button"
          onClick={onImport}
          className="mt-2 block w-full font-medium text-foreground underline underline-offset-4"
        >
          {t("chat:import.open")}
        </button>
      )}
    </p>
  );
}
