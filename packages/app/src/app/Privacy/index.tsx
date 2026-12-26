import { Logo } from "@duckutils/ui-kit/components/Logo";
import { LanguageMenu } from "@/containers/LanguageMenu";
import { ThemeToggle } from "@/containers/ThemeToggle";
import { useT } from "@/i18n";
import { formatDate } from "@/utilities/date";
import { CONTACT_EMAIL, POLICY_UPDATED } from "./constants";

/** The privacy policy of DuckAI and its extension. Open to everyone: it needs no sign-in. */
export function PrivacyPage() {
  const { t, language } = useT();

  return (
    <div className="h-(--app-h) overflow-auto">
      <header className="glass-sticky sticky top-3 z-30 mx-3 mt-3 flex h-[52px] items-center justify-between rounded-full px-4 md:mx-4 md:mt-4">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Logo className="size-6" />
          DuckAI
        </span>
        <div className="flex items-center gap-1">
          <LanguageMenu />
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8 leading-relaxed">
        <div>
          <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">{t("privacy:title")}</h1>
          <p className="text-muted-foreground">
            {t("privacy:updated", { date: formatDate(POLICY_UPDATED, "date", language) })}
          </p>
        </div>

        <p>{t("privacy:intro")}</p>

        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t("privacy:access.title")}</h2>
          <p>{t("privacy:access.intro")}</p>
          <ul className="list-disc space-y-1 pl-6">
            <li>{t("privacy:access.page")}</li>
            <li>{t("privacy:access.screenshots")}</li>
            <li>{t("privacy:access.actions")}</li>
          </ul>
          <p>{t("privacy:access.never")}</p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t("privacy:sharing.title")}</h2>
          <p>{t("privacy:sharing.body")}</p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t("privacy:promises.title")}</h2>
          <ul className="list-disc space-y-1 pl-6">
            <li>{t("privacy:promises.sold")}</li>
            <li>{t("privacy:promises.ads")}</li>
            <li>{t("privacy:promises.remote")}</li>
          </ul>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t("privacy:storage.title")}</h2>
          <p>{t("privacy:storage.body")}</p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t("privacy:contact.title")}</h2>
          <p>
            {t("privacy:contact.body")}{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-medium underline underline-offset-2"
            >
              {CONTACT_EMAIL}
            </a>
          </p>
        </section>
      </main>
    </div>
  );
}
