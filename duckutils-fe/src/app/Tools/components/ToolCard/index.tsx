import { ArrowRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { Tool } from "@/app/Tools/constants";
import { useT } from "@/i18n";

export function ToolCard({ to, name, Icon }: Tool) {
  const { t } = useT();
  return (
    <Link
      to={to}
      className="flex flex-col gap-4 rounded-xl bg-card p-4 text-xs ring-1 ring-foreground/10 outline-none hover:ring-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
        <Icon className="size-5" aria-hidden />
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="text-title font-medium">{t(`jobs:tools.${name}.title`)}</h2>
        <p className="leading-relaxed text-muted-foreground">
          {t(`jobs:tools.${name}.description`)}
        </p>
      </div>
      <span className="mt-auto flex items-center gap-1.5 font-medium">
        {t("common:actions.open")}
        <ArrowRightIcon className="size-3.5" aria-hidden />
      </span>
    </Link>
  );
}
