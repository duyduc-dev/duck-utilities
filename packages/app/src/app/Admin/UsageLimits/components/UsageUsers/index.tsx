import { useState, lazy, Suspense } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { USAGE_PAGE_SIZE } from "@/api/admin";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Input } from "@duckutils/ui-kit/components/Input";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useT } from "@/i18n";
import { useUsageUsers } from "@/queries/admin/usage-users";
import { messageText } from "@/utilities/message";
import { Pager } from "@/app/Admin/components/Pager";
import { limitLabel } from "@/app/Admin/UsageLimits/service";

const ManageUsage = lazy(() =>
  import("./ManageUsage").then((module) => ({ default: module.ManageUsage })),
);

export function UsageUsers() {
  const { t, language } = useT();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [managed, setManaged] = useState<string | null>(null);
  const query = useDebouncedValue(search.trim());
  const { data, error, isPending } = useUsageUsers({ search: query, page });
  // read from the list, so it follows every change made to the user
  const user = data?.items.find((item) => item.userId === managed);

  function handleSearch(value: string) {
    setSearch(value);
    setPage(0);
  }

  const used = (amount: number, limit: number | null) =>
    `${amount.toLocaleString(language)} / ${limitLabel(limit, t, language)}`;

  return (
    <section aria-label={t("admin:limits.users")} className="flex min-w-0 flex-col gap-3">
      <div className="relative w-full max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t("admin:users.search")}
          placeholder={t("admin:users.searchHint")}
          value={search}
          onChange={(event) => handleSearch(event.target.value)}
          className="pl-8"
        />
      </div>

      {error ? (
        <p role="alert" className="text-destructive">
          {t("admin:users.failed")} {messageText(error.message, t)}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label={t("admin:users.loading")} />
      ) : data ? (
        <>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("admin:users.user")}</th>
                  <th className="px-3 py-2 font-medium">{t("admin:limits.sessionUse")}</th>
                  <th className="px-3 py-2 font-medium">{t("admin:limits.weekUse")}</th>
                  <th className="px-3 py-2 font-medium">{t("admin:limits.kind")}</th>
                  <th className="px-3 py-2 font-medium">{t("admin:limits.resets")}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.userId} className="border-b last:border-0">
                    <td className="max-w-72 min-w-48 px-3 py-2">
                      <span className="block truncate font-medium">{item.name || item.email}</span>
                      <span className="block truncate text-muted-foreground">{item.email}</span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {used(item.sessionUsed, item.sessionLimit)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {used(item.weekUsed, item.weekLimit)}
                    </td>
                    <td className="px-3 py-2">
                      {item.hasOverride ? t("admin:limits.custom") : t("admin:limits.default")}
                    </td>
                    <td className="px-3 py-2">{item.resets.length.toLocaleString(language)}</td>
                    <td className="px-3 py-2 text-right">
                      <Button variant="outline" size="sm" onClick={() => setManaged(item.userId)}>
                        {t("admin:limits.manage")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.items.length === 0 ? (
              <p className="p-6 text-center text-muted-foreground">{t("admin:users.none")}</p>
            ) : null}
          </div>
          <Pager
            page={{
              content: data.items,
              currentPage: page,
              totalPages: Math.ceil(data.total / USAGE_PAGE_SIZE),
              totalItems: data.total,
              pageSize: USAGE_PAGE_SIZE,
            }}
            onPage={setPage}
          />
        </>
      ) : null}

      {user ? (
        <Suspense fallback={null}>
          <ManageUsage user={user} onClose={() => setManaged(null)} />
        </Suspense>
      ) : null}
    </section>
  );
}
