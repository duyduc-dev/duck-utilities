import { WarningIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useBrowserApprovals } from "@/hooks/useBrowserApprovals";
import type { BrowserApproval as Approval } from "@/lib/browser/models";
import { useT } from "@/i18n";
import type { Translate } from "@/i18n/models";
import { ApprovalKind, kindOf } from "@/utilities/approvalKind";

const MAX_TEXT_LENGTH = 200;

interface BrowserApprovalProps {
  approval: Approval;
}

/** The question of the card, in plain words: what the step does and what the user risks by saying yes. */
function wordsOf(approval: Approval, label: string, t: Translate) {
  const { action, number, url } = approval;
  const text = approval.text ?? "";
  if (action === "open") return { title: t("chat:browser.ask.open"), note: url ?? "" };
  if (action === "navigate") return { title: t("chat:browser.ask.navigate"), note: url ?? "" };
  if (action === "press") return { title: t("chat:browser.ask.press", { key: text }), note: "" };
  if (action === "type") {
    return {
      title: label ? t("chat:browser.ask.typeInto", { label }) : t("chat:browser.ask.type"),
      note: "",
    };
  }
  switch (kindOf(label)) {
    case ApprovalKind.Send:
      return { title: t("chat:browser.ask.send"), note: t("chat:browser.ask.sendNote") };
    case ApprovalKind.Delete:
      return { title: t("chat:browser.ask.delete"), note: t("chat:browser.ask.deleteNote") };
    case ApprovalKind.Pay:
      return { title: t("chat:browser.ask.pay"), note: t("chat:browser.ask.payNote") };
    case ApprovalKind.Submit:
      return { title: t("chat:browser.ask.submit"), note: t("chat:browser.ask.submitNote") };
    default:
      return {
        title: label
          ? t("chat:browser.ask.click", { label })
          : t("chat:browser.ask.clickNumber", { number }),
        note: "",
      };
  }
}

/** Asks the user before the assistant clicks, types or opens in their browser. It goes away when the run ends. */
export function BrowserApproval({ approval }: BrowserApprovalProps) {
  const { t } = useT();
  const decide = useBrowserApprovals((state) => state.decide);
  const label = approval.label ?? "";
  const text = approval.text ?? "";
  const shown = text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text;
  const { title, note } = wordsOf(approval, label, t);
  const site = approval.host || approval.title || t("chat:browser.thisPage");
  const isTyped = approval.action === "type";
  const hasContext =
    Boolean(label) || isTyped || approval.action === "open" || approval.action === "navigate";

  return (
    <div
      role="group"
      aria-label={title}
      className="glass flex w-full max-w-xl flex-col gap-3.5 rounded-3xl p-5 text-sm"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300"
        >
          <WarningIcon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-title font-semibold break-words">{title}</p>
          {note ? <p className="text-muted-foreground">{note}</p> : null}
        </div>
      </div>
      {approval.why ? (
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">{t("chat:browser.ask.why")}</span>{" "}
          {approval.why}
        </p>
      ) : null}
      {hasContext ? (
        <div className="rounded-2xl bg-glass-strong px-4 py-3 leading-[22px]">
          <p className="mb-0.5 text-xs text-muted-foreground">
            {isTyped
              ? t("chat:browser.ask.typedOn", { site })
              : approval.url
                ? t("chat:browser.ask.addressFrom", { site })
                : t("chat:browser.ask.onSite", { site, label })}
          </p>
          <p className="break-words">{isTyped ? `“${shown}”` : approval.url || label}</p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button className="h-[38px] rounded-full px-5" onClick={() => decide(approval.id, "allow")}>
          {t("chat:browser.ask.allowOnce")}
        </Button>
        <Button
          variant="outline"
          className="h-[38px] rounded-full px-5"
          onClick={() => decide(approval.id, "deny")}
        >
          {t("chat:browser.ask.deny")}
        </Button>
      </div>
    </div>
  );
}
