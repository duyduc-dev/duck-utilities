import type { CalloutStyle, CalloutVariant } from "./models";

/** The kinds of callout, named as GitHub names its alerts, so they read as `> [!NOTE]` in Markdown. */
export const CALLOUT_VARIANTS: Record<CalloutVariant, CalloutStyle> = {
  note: { icon: "💡", tone: "bg-blue-500/10" },
  tip: { icon: "✅", tone: "bg-green-500/10" },
  important: { icon: "📌", tone: "bg-purple-500/10" },
  warning: { icon: "⚠️", tone: "bg-amber-500/15" },
  caution: { icon: "🚫", tone: "bg-red-500/10" },
};

export const CALLOUT_ORDER = Object.keys(CALLOUT_VARIANTS) as CalloutVariant[];

export const DEFAULT_CALLOUT_VARIANT: CalloutVariant = "note";
