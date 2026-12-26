import { TOOLS } from "@/app/Tools/constants";
import { ToolCard } from "@/app/Tools/components/ToolCard";
import { useT } from "@/i18n";

export function ToolsSection() {
  const { t } = useT();
  return (
    <section aria-labelledby="tools-heading" className="flex flex-col gap-3">
      <h2 id="tools-heading" className="text-base font-medium">
        {t("jobs:tools.title")}
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map((tool) => (
          <ToolCard key={tool.to} {...tool} />
        ))}
      </div>
    </section>
  );
}
