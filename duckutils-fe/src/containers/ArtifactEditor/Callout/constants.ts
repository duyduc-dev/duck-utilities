/** The kinds of callout, named as GitHub names its alerts, so they read as `> [!NOTE]` in Markdown. */
export const CALLOUT_VARIANTS = {
  note: { label: "Note", icon: "💡", tone: "bg-blue-500/10" },
  tip: { label: "Tip", icon: "✅", tone: "bg-green-500/10" },
  important: { label: "Important", icon: "📌", tone: "bg-purple-500/10" },
  warning: { label: "Warning", icon: "⚠️", tone: "bg-amber-500/15" },
  caution: { label: "Caution", icon: "🚫", tone: "bg-red-500/10" },
} as const;

export type CalloutVariant = keyof typeof CALLOUT_VARIANTS;

export const CALLOUT_ORDER = Object.keys(CALLOUT_VARIANTS) as CalloutVariant[];

export const DEFAULT_CALLOUT_VARIANT: CalloutVariant = "note";
