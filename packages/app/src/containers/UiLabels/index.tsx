import type { ReactNode } from "react";
import { UiLabelsProvider } from "@duckutils/ui-kit/labels";
import { useT } from "@/i18n";

interface UiLabelsProps {
  children: ReactNode;
}

/** Gives the kit's components their words in the language on screen. */
export function UiLabels({ children }: UiLabelsProps) {
  const { t } = useT();

  return (
    <UiLabelsProvider
      labels={{
        close: t("common:actions.close"),
        sidebarTitle: t("nav:sidebar.title"),
        sidebarDescription: t("nav:sidebar.description"),
        sidebarToggle: t("nav:sidebar.toggle"),
      }}
    >
      {children}
    </UiLabelsProvider>
  );
}
