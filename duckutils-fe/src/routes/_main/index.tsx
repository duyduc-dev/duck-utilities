import { ArrowRightIcon, FileDocIcon, FileTextIcon } from "@phosphor-icons/react";
import { createFileRoute, Link } from "@tanstack/react-router";

const TOOLS = [
  {
    to: "/tools/translate-pdf",
    title: "Translate PDF",
    description: "Translate a document and keep its layout, figures and tables.",
    Icon: FileTextIcon,
  },
  {
    to: "/tools/pdf-to-word",
    title: "PDF to Word",
    description: "Turn a PDF into an editable Word file. The layout is approximate.",
    Icon: FileDocIcon,
  },
] as const;

export const Route = createFileRoute("/_main/")({
  component: ToolsPage,
});

function ToolsPage() {
  return (
    <div className="flex flex-col gap-6 p-4 lg:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Tools</h1>
        <p className="text-muted-foreground">Pick a tool to get started</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] gap-4">
        {TOOLS.map(({ to, title, description, Icon }) => (
          <Link
            key={to}
            to={to}
            className="flex flex-col gap-4 rounded-xl bg-card p-4 text-xs ring-1 ring-foreground/10 hover:ring-foreground"
          >
            <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
              <Icon className="size-5" aria-hidden />
            </div>
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-medium">{title}</h2>
              <p className="leading-relaxed text-muted-foreground">{description}</p>
            </div>
            <span className="flex items-center gap-1.5 font-medium">
              Open
              <ArrowRightIcon className="size-3.5" aria-hidden />
            </span>
          </Link>
        ))}
        <div className="flex min-h-35 items-center justify-center rounded-xl border border-dashed p-4 text-xs text-muted-foreground">
          More tools coming
        </div>
      </div>
    </div>
  );
}
