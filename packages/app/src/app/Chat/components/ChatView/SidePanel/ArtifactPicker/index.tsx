import { useState } from "react";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Input } from "@duckutils/ui-kit/components/Input";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useArtifacts } from "@/queries/artifacts/list";
import { useChatArtifacts } from "@/queries/artifacts/of-chat";
import { sayError } from "@/utilities/errorText";
import { ArtifactSection } from "./ArtifactSection";
import { buildPickerItems } from "./service";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface ArtifactPickerProps {
  /** The open chat: its documents are listed first. None for a new chat. */
  chatId: string | undefined;
  onPick: (id: string) => void;
  onClose: () => void;
}

/**
 * "Choose a document" for the side panel: the documents of this chat first, then the library. Choosing one opens it;
 * it joins the chat when a message is sent with it open.
 */
export function ArtifactPicker({ chatId, onPick, onClose }: ArtifactPickerProps) {
  const { t } = useT();
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim());
  const inChat = useChatArtifacts(chatId);
  const library = useArtifacts(query);

  const { chatItems, libraryItems } = buildPickerItems(
    inChat.data ?? [],
    library.data ?? [],
    query,
  );
  const isEmpty = !library.isPending && chatItems.length === 0 && libraryItems.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b pr-2 pl-4">
        <h2 className="font-medium">{t("artifacts:choose")}</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("common:actions.close")}
          onClick={onClose}
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      <div className="relative m-3">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          autoFocus
          aria-label={t("artifacts:search")}
          placeholder={t("artifacts:searchHint")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-8"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {library.isPending ? (
          <Skeleton className="m-1 h-24" aria-label={t("artifacts:loading")} />
        ) : library.error && !library.data ? (
          <p role="alert" className="px-2 text-destructive">
            {t("artifacts:loadFailed")} {messageText(sayError(library.error), t)}
          </p>
        ) : isEmpty ? (
          <p className="px-2 text-muted-foreground">
            {query ? t("artifacts:noMatch", { query }) : t("artifacts:none")}
          </p>
        ) : (
          <>
            <ArtifactSection
              label={t("artifacts:inChat")}
              items={chatItems}
              onPick={onPick}
              className="mb-3"
            />
            <ArtifactSection label={t("nav:library")} items={libraryItems} onPick={onPick} />
          </>
        )}
      </div>
    </div>
  );
}
