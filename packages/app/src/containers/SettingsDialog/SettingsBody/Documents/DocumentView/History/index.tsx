import { useState } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useVersions } from "@/queries/memory/versions";
import { LoadError } from "@/containers/SettingsDialog/SettingsBody/MemorySection/LoadError";
import { VersionRow } from "./VersionRow";

/** What the document said before; read once it is asked for. */
export function History({ documentId }: { documentId: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-6 border-t pt-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 rounded-md font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <CaretRightIcon
          aria-hidden
          className={cn("size-3.5 transition-transform", open && "rotate-90")}
        />
        {t("settings:memory.history")}
      </button>
      {open ? <Versions documentId={documentId} /> : null}
    </div>
  );
}

function Versions({ documentId }: { documentId: string }) {
  const { t } = useT();
  const versions = useVersions(documentId);

  if (versions.isPending) {
    return <Skeleton className="mt-2 h-20 w-full" aria-label={t("settings:loading")} />;
  }
  if (!versions.data) {
    return <LoadError error={versions.error} onRetry={() => void versions.refetch()} />;
  }
  if (versions.data.length === 0) {
    return <p className="mt-2 text-muted-foreground">{t("settings:memory.noHistory")}</p>;
  }

  return (
    <ul className="mt-2 divide-y">
      {versions.data.map((version) => (
        <VersionRow key={version.versionId} version={version} />
      ))}
    </ul>
  );
}
