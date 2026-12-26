import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetTitle } from "@duckutils/ui-kit/components/Sheet";
import { useT } from "@/i18n";

interface SidePanelSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

/** Too narrow for two columns: the panel covers the page. */
export function SidePanelSheet({ open, onOpenChange, children }: SidePanelSheetProps) {
  const { t } = useT();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-full"
      >
        <SheetTitle className="sr-only">{t("chat:sidePanel")}</SheetTitle>
        <div className="flex min-h-0 flex-1 flex-col bg-sidebar">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
