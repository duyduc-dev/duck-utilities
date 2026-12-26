import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon, CaretDownIcon } from "@phosphor-icons/react";
import { Button, buttonVariants } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";

interface ToolPageProps {
  title: string;
  description: string;
  history: ReactNode;
  children: ReactNode;
}

/** The page of one tool: a way back to the tools, the history beside the work (a fold-out section when narrow). */
export function ToolPage({ title, description, history, children }: ToolPageProps) {
  const { t } = useT();
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  function handleToggleHistory() {
    setIsHistoryOpen((open) => !open);
  }

  return (
    <div className="flex flex-1 flex-col gap-3 p-3 lg:flex-row lg:pl-4">
      <div className="shrink-0 lg:w-72">
        <Button
          variant="outline"
          className="w-full justify-between rounded-full lg:hidden"
          aria-expanded={isHistoryOpen}
          onClick={handleToggleHistory}
        >
          {t("jobs:history.title")}
          <CaretDownIcon
            aria-hidden
            className={cn("transition-transform", isHistoryOpen && "rotate-180")}
          />
        </Button>
        <div className={cn("mt-3 lg:mt-0 lg:block", isHistoryOpen ? "block" : "hidden")}>
          {history}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-6 p-1 lg:py-3 lg:pr-3 lg:pl-0">
        <div className="flex items-start gap-3">
          <Link
            to="/tools"
            aria-label={t("jobs:tools.back")}
            title={t("jobs:tools.back")}
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon" }),
              "mt-0.5 shrink-0 rounded-full",
            )}
          >
            <ArrowLeftIcon aria-hidden />
          </Link>
          <div className="min-w-0">
            <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">{title}</h1>
            <p className="text-muted-foreground">{description}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
