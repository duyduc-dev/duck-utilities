import { Link } from "@tanstack/react-router";
import type { ArtifactVersion } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { chatTitle, relativeTime } from "@/utilities/chat";

interface VersionItemProps {
  item: ArtifactVersion;
  /** The document is at this version. */
  current: boolean;
  restoring: boolean;
  onRestore: (version: number) => void;
}

export function VersionItem({ item, current, restoring, onRestore }: VersionItemProps) {
  const { t, language } = useT();

  function handleRestore() {
    onRestore(item.version);
  }

  return (
    <li className="flex items-center gap-2 rounded-md px-2 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="truncate">
          {item.author === "user" ? t("artifacts:history.you") : t("admin:conversation.assistant")}
          {item.author === "assistant" && item.conversationId ? (
            <>
              {" · "}
              <Link
                to="/chat"
                search={{ id: item.conversationId }}
                className="underline-offset-2 hover:underline"
              >
                {chatTitle(item.conversationTitle ?? "", t)}
              </Link>
            </>
          ) : null}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {t("artifacts:history.version", { version: item.version })} ·{" "}
          {relativeTime(item.createdAt, t, language)}
        </p>
      </div>
      {current ? (
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {t("artifacts:history.current")}
        </span>
      ) : (
        <Button size="xs" variant="outline" disabled={restoring} onClick={handleRestore}>
          {t("artifacts:history.restore")}
        </Button>
      )}
    </li>
  );
}
