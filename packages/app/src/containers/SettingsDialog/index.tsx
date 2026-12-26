import { useRef } from "react";
import { Dialog, DialogContent, DialogTitle } from "@duckutils/ui-kit/components/Dialog";
import { useModalStore } from "@/hooks/useModalStore";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useT } from "@/i18n";
import type { SettingsSection } from "./models";
import { SettingsBody } from "./SettingsBody";

/** The settings, shown by the hash route "#settings/<section>". */
export default function SettingsDialog() {
  const { t } = useT();
  const { route, select, close } = useHashRoute();
  const popup = useRef<HTMLDivElement>(null);

  // gone from the hash a moment before the outlet takes this away
  if (route?.name !== "settings") return null;
  const [section = "account", view, documentId] = route.segments;

  function handleSelect(next: SettingsSection) {
    void select("settings", next);
  }

  function handleOpenChange(open: boolean) {
    // while a question is asked over the settings, keys and clicks are its own
    if (!open && !useModalStore.getState().stack.length) close();
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent
        ref={popup}
        // not the search box, which would raise a phone's keyboard
        initialFocus={popup}
        className="flex h-[min(40rem,var(--dialog-h))] max-w-4xl flex-col gap-0 overflow-hidden max-sm:top-(--titlebar-inset) max-sm:left-0 max-sm:h-(--app-dvh) max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 sm:rounded-3xl"
      >
        <header className="flex h-14 shrink-0 items-center border-b border-edge px-5 pr-14">
          <DialogTitle className="text-title font-semibold">{t("settings:title")}</DialogTitle>
        </header>
        <SettingsBody
          section={section}
          view={view}
          documentId={documentId}
          onSelect={handleSelect}
        />
      </DialogContent>
    </Dialog>
  );
}
