import { formatDate } from "@/utilities/date";
import { useState } from "react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import type { ExportContents } from "../models";

interface ChatPickerProps {
  contents: ExportContents;
  selected: ReadonlySet<string>;
  onSelect: (selected: Set<string>) => void;
  onBack: () => void;
  onContinue: () => void;
}

/** The chats of the export, to choose which ones to bring over. */
export function ChatPicker({ contents, selected, onSelect, onBack, onContinue }: ChatPickerProps) {
  const { t, language } = useT();
  const [query, setQuery] = useState("");
  const { chats, ignored, empty } = contents;

  const search = query.trim().toLocaleLowerCase();
  const shown = search
    ? chats.filter((chat) => chat.title.toLocaleLowerCase().includes(search))
    : chats;
  const allShown = shown.length > 0 && shown.every((chat) => selected.has(chat.id));

  const handleToggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    onSelect(next);
  };

  const handleToggleAll = () => {
    const next = new Set(selected);
    for (const { id } of shown) {
      if (allShown) next.delete(id);
      else next.add(id);
    }
    onSelect(next);
  };

  return (
    <>
      <div className="flex min-h-0 flex-col gap-2 px-5">
        {ignored.length ? (
          <p className="text-muted-foreground">
            {t("chat:import.ignored", { files: ignored.join(", ") })}
          </p>
        ) : null}
        {empty ? (
          <p className="text-muted-foreground">{t("chat:import.empty", { count: empty })}</p>
        ) : null}
        <input
          type="search"
          aria-label={t("chat:import.search")}
          placeholder={t("chat:import.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-8 rounded-lg border bg-background px-2 outline-none focus-visible:border-ring"
        />
        <label className="flex items-center gap-2 px-2 font-medium">
          <input
            type="checkbox"
            checked={allShown}
            disabled={!shown.length}
            onChange={handleToggleAll}
            className="size-3.5 accent-primary"
          />
          {search ? t("chat:import.selectMatching") : t("chat:import.selectAll")}
        </label>
        <ul className="h-[40dvh] overflow-y-auto rounded-lg border">
          {shown.map((chat) => (
            // only the rows in sight are laid out: an export can hold thousands
            <li
              key={chat.id}
              className="[contain-intrinsic-size:auto_2.75rem] [content-visibility:auto]"
            >
              <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 hover:bg-muted">
                <input
                  type="checkbox"
                  checked={selected.has(chat.id)}
                  onChange={() => handleToggle(chat.id)}
                  className="size-3.5 shrink-0 accent-primary"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{chat.title}</span>
                  <span className="block text-muted-foreground">
                    {formatDate(chat.updatedAt, "numeric", language)} ·{" "}
                    {t("chat:import.messages", { count: chat.messages })}
                  </span>
                </span>
              </label>
            </li>
          ))}
          {shown.length ? null : (
            <li className="px-2 py-3 text-center text-muted-foreground">
              {t("chat:import.noMatch")}
            </li>
          )}
        </ul>
        <p role="status">{t("chat:import.selected", { count: selected.size })}</p>
      </div>
      <div className="flex flex-col-reverse gap-2 p-5 pt-0 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onBack}>
          {t("chat:import.other")}
        </Button>
        <Button onClick={onContinue}>{t("chat:import.continue")}</Button>
      </div>
    </>
  );
}
