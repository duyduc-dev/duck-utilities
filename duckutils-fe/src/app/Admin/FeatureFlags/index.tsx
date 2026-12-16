import { useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Input } from "@/components/Input";
import { Skeleton } from "@/components/Skeleton";
import { Switch } from "@/components/Switch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useT } from "@/i18n";
import { useAdminFeatureFlags } from "@/queries/admin/feature-flags";
import { useSetFeatureFlag } from "@/queries/admin/feature-flag-change";
import { messageText } from "@/utilities/message";
import { sayError } from "@/utilities/errorText";
import { dateTime } from "../service";

export function FeatureFlagsPage() {
  const { t, language } = useT();
  const flags = useAdminFeatureFlags();
  const change = useSetFeatureFlag();
  const failure = change.error ?? flags.error;
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);

  // lower case, with runs of spaces made one, so "Herdr   CHAT" finds "herdr chat"
  const simplify = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean).join(" ");
  const wanted = simplify(debouncedSearch);
  const shown = flags.data?.filter(
    (flag) => simplify(flag.key).includes(wanted) || simplify(flag.description).includes(wanted),
  );

  return (
    <div className="flex min-w-0 flex-col gap-6 p-4 lg:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("admin:flags.title")}</h1>
        <p className="text-muted-foreground">{t("admin:flags.hint")}</p>
      </div>

      <div className="relative w-full max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t("admin:flags.search")}
          placeholder={t("admin:flags.searchHint")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-8"
        />
      </div>

      {flags.isPending ? (
        <Skeleton className="h-16 w-full" aria-label={t("admin:loading")} />
      ) : null}

      {flags.data?.length === 0 ? (
        <p className="text-muted-foreground">{t("admin:flags.none")}</p>
      ) : null}

      {flags.data?.length && shown?.length === 0 ? (
        <p className="text-muted-foreground">{t("admin:flags.noMatch")}</p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {shown?.map((flag) => (
          <li key={flag.key} className="flex items-center justify-between gap-4 rounded-xl border p-4">
            <div className="min-w-0">
              <p className="font-mono font-semibold">{flag.key}</p>
              <p className="text-muted-foreground">{flag.description}</p>
              <p className="text-muted-foreground">
                {t("admin:flags.updated", {
                  when: dateTime(flag.updatedAt, t, language),
                  by: flag.updatedBy ?? t("admin:flags.database"),
                })}
              </p>
            </div>
            <Switch
              aria-label={flag.key}
              checked={flag.enabled}
              disabled={change.isPending}
              onCheckedChange={(enabled) => change.mutate({ key: flag.key, enabled })}
            />
          </li>
        ))}
      </ul>

      {failure ? (
        <p role="alert" className="text-destructive">
          {messageText(sayError(failure), t)}
        </p>
      ) : null}
    </div>
  );
}
