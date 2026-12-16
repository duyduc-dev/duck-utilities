import { Link } from "@tanstack/react-router";
import { useT } from "@/i18n";

const TABS = [
  { to: "/admin/users", label: "admin:users.title" },
  { to: "/admin/usage", label: "admin:limits.title" },
  { to: "/admin/audit-logs", label: "admin:audit.title" },
  { to: "/admin/feature-flags", label: "admin:flags.title" },
] as const;

export function AdminTabs() {
  const { t } = useT();
  return (
    <nav aria-label={t("nav:admin")} className="flex gap-1 border-b px-4 lg:px-6">
      {TABS.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          className="-mb-px border-b-2 border-transparent px-3 py-2.5 text-muted-foreground transition-colors hover:text-foreground"
          activeProps={{ className: "border-foreground font-medium text-foreground" }}
        >
          {t(tab.label)}
        </Link>
      ))}
    </nav>
  );
}
