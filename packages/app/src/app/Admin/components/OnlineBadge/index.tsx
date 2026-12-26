import { useT } from "@/i18n";

/** The user has the app open now. Said in words too: the dot's colour is not the only sign. */
export function OnlineBadge() {
  const { t } = useT();

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-normal whitespace-nowrap">
      <span aria-hidden className="size-2 rounded-full bg-green-500" />
      {t("admin:users.online")}
    </span>
  );
}
