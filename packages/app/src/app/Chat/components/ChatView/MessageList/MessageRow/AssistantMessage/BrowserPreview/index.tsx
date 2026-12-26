import { FullAccessBadge } from "@/app/Chat/components/ChatView/MessageList/MessageRow/AssistantMessage/BrowserPreview/FullAccessBadge";
import { useEffect, useState } from "react";
import {
  ArrowSquareOutIcon,
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  CaretDownIcon,
  CaretUpIcon,
} from "@phosphor-icons/react";
import { usePlatform } from "@duckutils/platform/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { browserCaptureDeps } from "@/hooks/browserCaptureDeps";
import { useBrowserCaptures } from "@/hooks/useBrowserCaptures";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useT } from "@/i18n";
import { attachViewer, goToTab, pageInfoOf, refreshFrame } from "@/utilities/browserCapture";
import { SiteIcon } from "./SiteIcon";

interface BrowserPreviewProps {
  messageId: string;
  /** The reply is still being written: the card is the live one. */
  streaming: boolean;
}

/**
 * Between the steps and the answer of a reply: the tab DuckAI works on in the user's browser. While the
 * reply is written it is a live view, and afterwards a compact card with its last picture.
 */
export function BrowserPreview({ messageId, streaming }: BrowserPreviewProps) {
  const { t } = useT();
  const entry = useBrowserCaptures((state) => state.captures[messageId]);
  // live: the picture can be folded away; finished: it can be opened in place
  const [isOpen, setIsOpen] = useState(true);
  const [isLarge, setIsLarge] = useState(false);
  const hasPairing = !!usePlatform().browser?.pairing;
  const { open } = useHashRoute();

  // the live view is only fed while a card of the message is on screen
  useEffect(() => attachViewer(messageId), [messageId]);

  // a card brought back after a reload has its small picture, and a large one only sometimes
  const frame = entry?.frame ?? entry?.thumbnail;
  if (!entry || !frame) return null;
  const page = pageInfoOf(entry);

  const tabId = entry.tab.id;
  const label = page.title || page.host;
  const alt = t("chat:browserPreview.alt", { title: label });

  function handleGoToTab() {
    void goToTab(tabId, browserCaptureDeps);
  }

  function handleReconnect() {
    void open("settings", "browser");
  }

  function handleToggleLive() {
    setIsOpen(!isOpen);
  }

  function handleToggleLarge() {
    // opening shows the last picture at once, and one fresh one if the tab is still there
    if (!isLarge) void refreshFrame(messageId, browserCaptureDeps);
    setIsLarge(!isLarge);
  }

  // a reply being written has the live picture; one without it yet shows nothing
  if (streaming && entry.frame) {
    return (
      <div className="glass w-full max-w-xl overflow-hidden rounded-[22px]">
        <div className="flex h-[46px] items-center gap-2.5 px-3.5">
          <SiteIcon iconUrl={page.iconUrl} />
          <span className="min-w-0 truncate text-sm font-medium">{page.host}</span>
          <span className="inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full bg-glass-strong px-2.5 text-xs font-medium text-success">
            <span className="size-1.5 rounded-full bg-success motion-safe:animate-pulse" />
            {t("chat:browserPreview.live")}
          </span>
          <FullAccessBadge />
          <span className="flex-1" />
          <Button
            variant="outline"
            size="sm"
            className="rounded-full px-3"
            disabled={entry.gone}
            onClick={handleGoToTab}
          >
            {t("chat:browserPreview.goToTab")}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-expanded={isOpen}
            aria-label={t(isOpen ? "chat:browserPreview.hide" : "chat:browserPreview.show")}
            onClick={handleToggleLive}
          >
            {isOpen ? <CaretUpIcon aria-hidden /> : <CaretDownIcon aria-hidden />}
          </Button>
        </div>
        {isOpen ? (
          // the picture of the page stays opaque, and a white page is dimmed a little in the dark theme
          <img
            src={frame}
            alt={alt}
            className="mx-2 mb-2 block w-[calc(100%-1rem)] rounded-2xl dark:opacity-90"
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-xl flex-col gap-2 rounded-[22px] border border-edge bg-glass-strong p-2 shadow-[var(--highlight)]">
      <div className="flex items-center gap-3">
        <img
          src={entry.thumbnail ?? frame}
          alt={alt}
          className="h-12 w-16 shrink-0 rounded-xl border border-edge object-cover object-top dark:opacity-90"
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <SiteIcon iconUrl={page.iconUrl} />
            <span className="truncate">{label}</span>
          </span>
          <span className="truncate text-xs text-muted-foreground">{page.host}</span>
          <FullAccessBadge />
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={entry.gone}
          title={`${label} — ${page.host}`}
          aria-label={t("chat:browserPreview.openTab", { title: label })}
          onClick={handleGoToTab}
        >
          <ArrowSquareOutIcon aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-expanded={isLarge}
          aria-label={t(isLarge ? "chat:browserPreview.hide" : "chat:browserPreview.show")}
          onClick={handleToggleLarge}
        >
          {isLarge ? <ArrowsInSimpleIcon aria-hidden /> : <ArrowsOutSimpleIcon aria-hidden />}
        </Button>
      </div>
      {entry.gone && hasPairing ? (
        <Button variant="link" size="sm" className="self-start" onClick={handleReconnect}>
          {t("chat:browserPreview.reconnect")}
        </Button>
      ) : null}
      {isLarge ? (
        <img
          src={frame}
          alt={alt}
          className="block w-full rounded-2xl border border-edge dark:opacity-90"
        />
      ) : null}
    </div>
  );
}
