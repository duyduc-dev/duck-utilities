import { useState } from "react";
import { FileTextIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { Skeleton } from "@/components/Skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useArtifacts } from "@/queries/artifacts/list";
import { useChatArtifacts } from "@/queries/artifacts/of-chat";
import { relativeTime } from "@/utilities/chat";

interface ArtifactPickerProps {
  /** The open chat: its documents are listed first. None for a new chat. */
  chatId: string | undefined;
  onPick: (id: string) => void;
  onClose: () => void;
}

function ArtifactOption({
  artifact,
  onPick,
}: {
  artifact: ArtifactSummary;
  onPick: (id: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(artifact.id)}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FileTextIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{artifact.title}</span>
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {relativeTime(artifact.lastOpenedAt ?? artifact.updatedAt)}
        </span>
      </button>
    </li>
  );
}

/**
 * "Choose a document" for the side panel: the documents of this chat first, then the library. Choosing one opens it;
 * it joins the chat when a message is sent with it open.
 */
export function ArtifactPicker({ chatId, onPick, onClose }: ArtifactPickerProps) {
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim());
  const inChat = useChatArtifacts(chatId);
  const library = useArtifacts(query);

  // a document of this chat is listed once, in the first group, when it matches the search
  const needle = query.toLowerCase();
  const chatItems = (inChat.data ?? []).filter((item) => item.title.toLowerCase().includes(needle));
  const chatIds = new Set((inChat.data ?? []).map((item) => item.id));
  const libraryItems = (library.data ?? []).filter((item) => !chatIds.has(item.id));
  const isEmpty = !library.isPending && chatItems.length === 0 && libraryItems.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b pr-2 pl-4">
        <h2 className="font-medium">Choose a document</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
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
          aria-label="Search documents"
          placeholder="Search by title"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-8"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {library.isPending ? (
          <Skeleton className="m-1 h-24" aria-label="Loading documents" />
        ) : library.error && !library.data ? (
          <p role="alert" className="px-2 text-destructive">
            Could not load your documents. {library.error.message}
          </p>
        ) : isEmpty ? (
          <p className="px-2 text-muted-foreground">
            {query ? `No documents match “${query}”.` : "You have no documents yet."}
          </p>
        ) : (
          <>
            {chatItems.length > 0 ? (
              <section aria-label="In this chat" className="mb-3">
                <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">In this chat</h3>
                <ul>
                  {chatItems.map((item) => (
                    <ArtifactOption key={item.id} artifact={item} onPick={onPick} />
                  ))}
                </ul>
              </section>
            ) : null}
            {libraryItems.length > 0 ? (
              <section aria-label="Library">
                <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">Library</h3>
                <ul>
                  {libraryItems.map((item) => (
                    <ArtifactOption key={item.id} artifact={item} onPick={onPick} />
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
