import { TOOLS } from "@/app/Tools/constants";
import { ToolCard } from "@/app/Tools/components/ToolCard";
import { useT } from "@/i18n";

export function ToolsPage() {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-6 p-4 lg:p-6">
      <div>
        <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">{t("jobs:tools.title")}</h1>
        <p className="text-muted-foreground">{t("jobs:tools.hint")}</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] gap-4">
        {TOOLS.map((tool) => (
          <ToolCard key={tool.to} {...tool} />
        ))}
        <div className="flex min-h-35 items-center justify-center rounded-xl border border-dashed p-4 text-xs text-muted-foreground">
          {t("jobs:tools.more")}
        </div>
      </div>
    </div>
  );
}
