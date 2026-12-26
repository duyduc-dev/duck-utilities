import { useState } from "react";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import type { FlagUser } from "@/api/featureFlags/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Input } from "@duckutils/ui-kit/components/Input";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useT } from "@/i18n";
import { useUserSearch } from "@/queries/admin/user-search";

/** How many found users are listed; a longer list asks for a more exact search. */
const SHOWN_RESULTS = 5;

interface UserPickerProps {
  chosen: FlagUser[];
  onChange: (users: FlagUser[]) => void;
}

/** Search users by email or name, add them to the list, and remove them again by their chip. */
export function UserPicker({ chosen, onChange }: UserPickerProps) {
  const { t } = useT();
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim());
  const found = useUserSearch(query);

  const chosenIds = new Set(chosen.map((user) => user.id));
  const results = (query ? (found.data?.content ?? []) : [])
    .map((user): FlagUser => ({
      id: user.id,
      email: user.email,
      name: [user.firstName, user.lastName].filter(Boolean).join(" ") || null,
    }))
    .filter((user) => !chosenIds.has(user.id))
    .slice(0, SHOWN_RESULTS);
  const hasNoMatch = query !== "" && found.isSuccess && results.length === 0;

  function handleAdd(user: FlagUser) {
    onChange([...chosen, user]);
    setSearch("");
  }

  function handleRemove(id: string) {
    onChange(chosen.filter((user) => user.id !== id));
  }

  return (
    <div className="flex flex-col gap-2">
      {chosen.length > 0 ? (
        <ul aria-label={t("admin:flags.chosenUsers")} className="flex flex-wrap gap-1.5">
          {chosen.map((user) => (
            <li
              key={user.id}
              className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-0.5 pl-2.5"
            >
              <span>{user.email}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t("admin:flags.removeUser", { email: user.email })}
                onClick={() => handleRemove(user.id)}
              >
                <XIcon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="relative w-full max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t("admin:flags.findUser")}
          placeholder={t("admin:flags.findUserHint")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-8"
        />
      </div>

      {results.length > 0 ? (
        <ul aria-label={t("admin:flags.userResults")} className="flex max-w-sm flex-col gap-1">
          {results.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                onClick={() => handleAdd(user)}
                className="flex w-full flex-col rounded-lg border px-3 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="font-medium">{user.email}</span>
                {user.name ? <span className="text-muted-foreground">{user.name}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {hasNoMatch ? <p className="text-muted-foreground">{t("admin:users.none")}</p> : null}
    </div>
  );
}
