import { UploadSimpleIcon } from "@phosphor-icons/react";
import { useT } from "@/i18n";

/** Over the whole conversation while files are dragged over it. */
export function DropOverlay() {
  const { t } = useT();

  return (
    <div
      aria-hidden
      className="glass-menu pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-ink/40 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-200"
    >
      <span className="glass flex size-16 items-center justify-center rounded-full text-ink">
        <UploadSimpleIcon className="size-10" />
      </span>
      <p className="text-title font-medium">{t("chat:composer.dropFiles")}</p>
      <p className="text-muted-foreground">{t("chat:composer.dropKinds")}</p>
    </div>
  );
}
