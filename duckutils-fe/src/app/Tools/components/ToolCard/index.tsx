import { ArrowRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { Tool } from "@/app/Tools/constants";

export function ToolCard({ to, title, description, Icon }: Tool) {
  return (
    <Link
      to={to}
      className="flex flex-col gap-4 rounded-xl bg-card p-4 text-xs ring-1 ring-foreground/10 outline-none hover:ring-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
        <Icon className="size-5" aria-hidden />
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">{title}</h2>
        <p className="leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <span className="mt-auto flex items-center gap-1.5 font-medium">
        Open
        <ArrowRightIcon className="size-3.5" aria-hidden />
      </span>
    </Link>
  );
}
