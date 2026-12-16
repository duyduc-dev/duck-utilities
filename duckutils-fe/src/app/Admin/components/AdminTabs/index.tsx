import { Link } from "@tanstack/react-router";
import { useT } from "@/i18n";

const TABS = [
  { to: "/admin/users", label: "admin:users.title" },
  { to: "/admin/usage", label: "admin:limits.title" },
  { to: "/admin/audit-logs", label: "admin:audit.title" },
  { to: "/admin/feature-flags", label: "admin:flags.title" },
  { to: "/admin/server", label: "admin:server.title" },
  { to: "/admin/claude-agents", label: "admin:claudeAgents.title" },
] as const;

export function AdminTabs() {
  const { t } = useT();
  return (
    <nav aria-label={t("nav:admin")} // shrink-0: a box that scrolls may otherwise be squashed by a long page under it.
      // The line under the tabs is a shadow, so that the active tab's border covers it without
      // reaching out of the box, which would give a vertical scrollbar
      className="sticky top-0 z-10 flex shrink-0 gap-1 overflow-x-auto overflow-y-hidden bg-background px-4 whitespace-nowrap shadow-[inset_0_-1px_0_var(--border)] lg:px-6">
      {TABS.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          className="shrink-0 border-b-2 border-transparent px-3 py-2.5 text-muted-foreground transition-colors hover:text-foreground"
          activeProps={{ className: "border-foreground font-medium text-foreground" }}
        >
          {t(tab.label)}
        </Link>
      ))}
    </nav>
  );
}
