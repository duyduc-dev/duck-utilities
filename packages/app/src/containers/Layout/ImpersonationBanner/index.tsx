import { useState } from "react";
import { leaveImpersonation } from "@/api/admin";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useT } from "@/i18n";

/** Shown on every page while an admin is signed in as another user. */
export function ImpersonationBanner() {
  const impersonation = useAuthStore((state) => state.impersonation);
  const [leaving, setLeaving] = useState(false);
  const { t } = useT();

  if (!impersonation) return null;

  function handleLeave() {
    setLeaving(true);
    void leaveImpersonation();
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 bg-amber-500 px-4 py-2 text-xs font-medium text-black"
    >
      <span>
        {t("nav:impersonation.notice", {
          name: impersonation.name,
          email: impersonation.email,
        })}
      </span>
      <Button size="sm" variant="outline" disabled={leaving} onClick={handleLeave}>
        {t("nav:impersonation.back")}
      </Button>
    </div>
  );
}
