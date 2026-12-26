import { useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Input } from "@duckutils/ui-kit/components/Input";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useT } from "@/i18n";
import { useAdminFeatureFlags } from "@/queries/admin/feature-flags";
import { useSetFeatureFlag } from "@/queries/admin/feature-flag-change";
import { messageText } from "@/utilities/message";
import { sayError } from "@/utilities/errorText";
import { FlagRow } from "./components/FlagRow";

export function FeatureFlagsPage() {
  const { t } = useT();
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
        <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">{t("admin:flags.title")}</h1>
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
          <FlagRow
            key={flag.key}
            flag={flag}
            saving={change.isPending}
            onSave={(next) => change.mutate({ key: flag.key, ...next })}
          />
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
