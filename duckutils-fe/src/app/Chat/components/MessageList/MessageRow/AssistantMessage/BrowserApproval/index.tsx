import { CursorClickIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import { useBrowserApprovals } from "@/hooks/useBrowserApprovals";
import type { BrowserApproval as Approval } from "@/lib/browser/models";
import { useT } from "@/i18n";

const MAX_TEXT_LENGTH = 80;

interface BrowserApprovalProps {
  approval: Approval;
}

/** Asks the user before the assistant clicks or types in their browser. It goes away when the run ends. */
export function BrowserApproval({ approval }: BrowserApprovalProps) {
  const { t } = useT();
  const decide = useBrowserApprovals((state) => state.decide);
  const title = approval.title || t("chat:browser.thisPage");
  const text = approval.text ?? "";
  const shown = text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text;

  return (
    <div
      role="group"
      aria-label={t("chat:browser.waiting")}
      className="flex w-full max-w-md flex-col gap-2 rounded-xl border bg-muted/40 p-3 text-sm"
    >
      <p className="flex items-start gap-2">
        <CursorClickIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 break-words">
          {approval.action === "open"
            ? t("chat:browser.open", { url: approval.url ?? "" })
            : approval.action === "navigate"
              ? t("chat:browser.navigate", { url: approval.url ?? "" })
              : approval.action === "press"
                ? t("chat:browser.press", { key: shown, title })
                : approval.action === "click"
                  ? t("chat:browser.click", { number: approval.number, title })
                  : t("chat:browser.type", { number: approval.number, title, text: shown })}
        </span>
      </p>
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => decide(approval.id, "allow")}>
          {t("chat:browser.allow")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => decide(approval.id, "deny")}>
          {t("chat:browser.deny")}
        </Button>
        <span className="text-xs text-muted-foreground">{t("chat:browser.waiting")}</span>
      </div>
    </div>
  );
}
