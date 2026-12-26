import { useState } from "react";
import type { DocumentVersion } from "@/api/memory/models";
import { Button } from "@/components/Button";
import { MemoryText } from "@/containers/MemoryText";
import { useT } from "@/i18n";
import { useRestoreVersion } from "@/queries/memory/restore-version";
import { memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";
import { formatMoment } from "@/utilities/usageLimit";

export function VersionRow({ version }: { version: DocumentVersion }) {
  const { t, language } = useT();
  // restoring keeps the present text as a version, so it needs no question first
  const restore = useRestoreVersion();
  const [shown, setShown] = useState(false);

  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="min-w-0 flex-1 truncate">{version.title}</span>
        <span className="text-muted-foreground">
          {formatMoment(version.replacedAt, language)}
        </span>
        <span className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={shown}
            onClick={() => setShown(!shown)}
          >
            {shown ? t("settings:memory.hide") : t("settings:memory.show")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={restore.isPending}
            onClick={() => restore.mutate(version.versionId)}
          >
            {t("settings:memory.restore")}
          </Button>
        </span>
      </div>
      {restore.isError ? (
        <p role="alert" className="text-destructive">
          {messageText(memoryError(restore.error), t)}
        </p>
      ) : null}
      {shown ? (
        <MemoryText className="mt-2 rounded-lg bg-muted p-3">{version.content}</MemoryText>
      ) : null}
    </li>
  );
}
