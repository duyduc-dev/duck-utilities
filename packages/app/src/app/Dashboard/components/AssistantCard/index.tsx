import { ChatCircleIcon, PlusIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";

export function AssistantCard() {
  const { t } = useT();
  return (
    <section
      aria-labelledby="assistant-heading"
      className="flex flex-col gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:flex-row sm:items-center"
    >
      <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ChatCircleIcon className="size-6" aria-hidden />
      </div>
      <div className="flex flex-1 flex-col gap-1">
        <h2 id="assistant-heading" className="text-base font-medium">
          {t("dashboard:assistant.title")}
        </h2>
        <p className="text-muted-foreground">{t("dashboard:assistant.hint")}</p>
      </div>
      <Link to="/chat" search={{}} className={buttonVariants({ size: "lg" })}>
        <PlusIcon aria-hidden />
        {t("chat:newChat")}
      </Link>
    </section>
  );
}
