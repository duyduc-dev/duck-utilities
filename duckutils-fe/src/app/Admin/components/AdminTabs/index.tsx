import { Link } from "@tanstack/react-router";

const TABS = [
  { to: "/admin/users", label: "Users" },
  { to: "/admin/audit-logs", label: "Audit log" },
] as const;

export function AdminTabs() {
  return (
    <nav aria-label="Admin" className="flex gap-1 border-b px-4 lg:px-6">
      {TABS.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          className="-mb-px border-b-2 border-transparent px-3 py-2.5 text-muted-foreground transition-colors hover:text-foreground"
          activeProps={{ className: "border-foreground font-medium text-foreground" }}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
