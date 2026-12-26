import type { QueryClient } from "@tanstack/react-query";
import type { DriveStep, Driver } from "driver.js";
import type { Chat } from "@/api/chat/models";
import type { UsageReset, UsageScope } from "@/api/usage/models";
import { isDialogOpen, isShown, isTourRunning } from "@/lib/tour/service";
import { isReceivingAny } from "@/utilities/chatSync";
import {
  describeReset,
  formatMoment,
  RESET_SCOPES,
  suggestedScopes,
  WINDOW_SCOPES,
  windowState,
} from "@/utilities/usageLimit";
import type { ResetStepsInput, ShownResets } from "./models";

const STORAGE_KEY = "duckutils-reset-tour";
/** Ids remembered for each account; older resets are long gone. */
const KEPT_IDS = 50;
const POLL_MS = 100;
const GIVE_UP_MS = 6000;

function readShown(): ShownResets {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as ShownResets) ?? {};
  } catch {
    return {};
  }
}

export function hasNewReset(account: string, resets: UsageReset[]) {
  const shown = readShown()[account] ?? [];
  return resets.some((reset) => !shown.includes(reset.id));
}

export function markShown(account: string, resets: UsageReset[]) {
  const all = readShown();
  const ids = [...new Set([...(all[account] ?? []), ...resets.map((reset) => reset.id)])];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...all, [account]: ids.slice(-KEPT_IDS) }));
  } catch {
    // storage can be blocked: the tour is then offered again next time
  }
}

/** A reply is being received, or one on screen is still being written. */
function isReplyStreaming(queryClient: QueryClient) {
  if (isReceivingAny()) return true;
  return queryClient
    .getQueryCache()
    .findAll({ queryKey: ["chat", "item"], type: "active" })
    .some((query) =>
      (query.state.data as Chat | undefined)?.messages.some(
        (message) => message.status === "running" || message.status === "streaming",
      ),
    );
}

const elementOf = (target: string) => document.querySelector(`[data-tour="${target}"]`);

/** Whether the tour may start now: by itself it also waits for replies to end. */
export function canStart(queryClient: QueryClient, narrow: boolean, byItself: boolean) {
  const anchor = elementOf(narrow ? "sidebarToggle" : "userMenu");
  if (document.hidden || !anchor || !isShown(anchor) || isTourRunning() || isDialogOpen()) {
    return false;
  }
  return !byItself || !isReplyStreaming(queryClient);
}

/** Moves on once `target` is on screen and has stopped sliding in; gives the tour up if it never is. */
function moveWhenShown(driver: Driver, target: string) {
  const started = Date.now();
  let last = "";
  const timer = window.setInterval(() => {
    const element = elementOf(target);
    const box = element && isShown(element) ? element.getBoundingClientRect() : null;
    const place = box ? `${box.x},${box.y},${box.width}` : "";
    const settled = !!place && place === last;
    last = place;
    if (!settled && driver.isActive() && Date.now() - started < GIVE_UP_MS) return;
    window.clearInterval(timer);
    if (!driver.isActive()) return;
    if (settled) driver.moveNext();
    else driver.destroy();
  }, POLL_MS);
}

/** A step that opens what the next one points at, when Next is pressed. */
function openingStep(
  target: string,
  title: string,
  description: string,
  open: () => void,
  next: string,
): DriveStep {
  let pressed = false;
  return {
    element: `[data-tour="${target}"]`,
    popover: {
      title,
      description,
      onNextClick: (_element, _step, { driver }) => {
        if (pressed) return;
        pressed = true;
        open();
        moveWhenShown(driver, next);
      },
    },
  };
}

/** The way to the resets and what each does. Nothing here presses "Use": that is left to the user. */
export function buildResetSteps({
  resets,
  limits,
  narrow,
  t,
  language,
  openSidebar,
  openSettings,
}: ResetStepsInput): DriveStep[] {
  const now = Date.now();
  const held = RESET_SCOPES.filter((scope) => resets.some((reset) => reset.scope === scope));
  const full = WINDOW_SCOPES.filter((scope) => windowState(limits[scope], now).percent === 100);
  const suggested = suggestedScopes(resets, full, full);
  // with a limit used up, the reset to use comes first
  const scopes = [...held].sort(
    (a, b) => Number(suggested.includes(b)) - Number(suggested.includes(a)),
  );
  const names = new Intl.ListFormat(language).format(
    WINDOW_SCOPES.filter((scope) => held.includes(scope) || held.includes("all")).map((scope) =>
      t(`settings:resetTour.limit.${scope}`),
    ),
  );
  const intro = t("settings:resetTour.intro", { limits: names });
  const first = resets.find((item) => item.scope === scopes[0])!;

  const steps: DriveStep[] = [];
  if (narrow) {
    steps.push(
      openingStep(
        "sidebarToggle",
        t("settings:resetTour.title"),
        `${intro} ${t("settings:resetTour.sidebar")}`,
        openSidebar,
        "userMenu",
      ),
    );
  }
  const menu = t("settings:resetTour.menu");
  steps.push(
    openingStep(
      "userMenu",
      narrow ? t("settings:title") : t("settings:resetTour.title"),
      narrow ? menu : `${intro} ${menu}`,
      openSettings,
      "settings-usage",
    ),
    openingStep(
      "settings-usage",
      t("settings:sections.usage"),
      t("settings:resetTour.usage"),
      () => {},
      `reset-${first.id}`,
    ),
  );

  const usedOf = (scope: UsageScope) => windowState(limits[scope], now).percent;

  for (const scope of scopes) {
    const reset = resets.find((item) => item.scope === scope)!;
    const count = resets.filter((item) => item.scope === scope).length;
    let used: string;
    if (scope === "all") {
      used = t("settings:resetTour.usedBoth", {
        session: usedOf("session") ?? 0,
        week: usedOf("week") ?? 0,
      });
    } else {
      const percent = usedOf(scope);
      used =
        percent === null
          ? t("settings:resetTour.unlimited")
          : t("settings:resetTour.used", { percent });
    }
    const { clears, warning } = describeReset(limits, scope, now, [], t);
    // which to use: the one for both is not spent where a single one does
    let advice = "";
    if (full.length > 0 && suggested.includes(scope) && !warning) {
      advice = t("settings:resetTour.useNow");
    } else if (scope === "all" && held.length > 1) {
      advice = t("settings:resetTour.keepAll");
    }
    const parts = [
      used,
      clears,
      warning,
      advice,
      t("settings:resetTour.expires", { time: formatMoment(reset.expiresAt, language) }),
      count > 1 ? t("settings:resetTour.count", { total: count }) : "",
      t("settings:resetTour.yours"),
    ];
    steps.push({
      element: `[data-tour="reset-${reset.id}"]`,
      // the user may press "Use" from here; the tour then steps aside for the question
      disableActiveInteraction: false,
      onHighlighted: (element, _step, { driver }) => {
        element
          ?.querySelector("button")
          ?.addEventListener("click", () => driver.destroy(), { once: true });
      },
      popover: {
        title: t(`settings:resetTour.reset.${scope}`),
        description: parts.filter(Boolean).join(" "),
      },
    });
  }

  // forward only: going back would mean closing what was opened
  return steps.map((step) => ({
    ...step,
    popover: { ...step.popover, showButtons: ["next", "close"], onPrevClick: () => {} },
  }));
}
