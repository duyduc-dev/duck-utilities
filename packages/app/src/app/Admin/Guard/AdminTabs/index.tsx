import { Link } from "@tanstack/react-router";
import { SEGMENTED_LIST, SEGMENTED_TAB } from "@duckutils/ui-kit/components/Tabs/segmented";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useT } from "@/i18n";

const TABS = [
  { to: "/admin/users", label: "admin:users.title" },
  { to: "/admin/usage", label: "admin:limits.title" },
  { to: "/admin/audit-logs", label: "admin:audit.title" },
  { to: "/admin/feature-flags", label: "admin:flags.title" },
  { to: "/admin/server", label: "admin:server.title" },
] as const;

export function AdminTabs() {
  const { t } = useT();
  return (
    // 12px under the header pill; shrink-0: a box that scrolls may otherwise be squashed by a long page under it
    <div className="shrink-0 px-4 pt-3 lg:px-6">
      <nav aria-label={t("nav:admin")} className={SEGMENTED_LIST}>
        {TABS.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            // the link marks the open page with aria-current, so the active look needs no second class list
            className={cn(
              SEGMENTED_TAB,
              "aria-[current=page]:bg-ink aria-[current=page]:font-medium aria-[current=page]:text-ink-foreground",
            )}
          >
            {t(tab.label)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
