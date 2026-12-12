import { useState } from "react";
import { Group, Panel, Separator, type Layout } from "react-resizable-panels";
import type { ChatMessage } from "@/api/chat/models";
import { ChatHeader } from "@/app/Chat/components/ChatHeader";
import { Composer } from "@/app/Chat/components/Composer";
import { EmptyHeading, EmptySuggestions } from "@/app/Chat/components/EmptyState";
import { FilePanel } from "@/app/Chat/components/FilePanel";
import { MessageList } from "@/app/Chat/components/MessageList";
import { DEFAULT_PANEL_SIZE, PANEL_SIZE_STORAGE_KEY } from "@/app/Chat/constants";
import type { ModelChoice, PanelFile, SendInput } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/Sheet";
import { Skeleton } from "@/components/Skeleton";
import { ArtifactPicker } from "@/containers/ArtifactPicker";
import { ArtifactView } from "@/containers/ArtifactView";
import type { AssistantEdit } from "@/containers/ArtifactView/models";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useMediaQuery } from "@/hooks/useMediaQuery";

interface ChatViewProps {
  /** The open chat; none for a new one. */
  chatId: string | undefined;
  title: string;
  messages: ChatMessage[];
  /** Why the chat cannot be shown (not found, network), if so. */
  loadError: string;
  loading: boolean;
  streaming: boolean;
  sendError: string;
  /** The document open in the side panel. */
  artifactId: string | undefined;
  /** The document the next message is about, shown as a chip above the box; null when none. */
  focus: { id: string; title: string } | null;
  onDropFocus: () => void;
  /** The last change the assistant made to the open document, which Undo can take back. */
  assistantEdit: AssistantEdit | null;
  onAssistantEditDone: () => void;
  choice: ModelChoice;
  onSend: (input: SendInput) => void;
  onStop: () => void;
  onRetry: (assistantMessageId: string) => void;
  onNew: () => void;
  onOpenArtifact: (id: string) => void;
  onCloseArtifact: () => void;
}

export function ChatView({
  chatId,
  title,
  messages,
  loadError,
  loading,
  streaming,
  sendError,
  artifactId,
  focus,
  onDropFocus,
  assistantEdit,
  onAssistantEditDone,
  choice,
  onSend,
  onStop,
  onRetry,
  onNew,
  onOpenArtifact,
  onCloseArtifact,
}: ChatViewProps) {
  const [codeFile, setCodeFile] = useState<PanelFile | null>(null);
  const [seed, setSeed] = useState({ text: "", count: 0 });
  const [panelSize, setPanelSize] = useLocalStorage<number>(
    PANEL_SIZE_STORAGE_KEY,
    DEFAULT_PANEL_SIZE,
  );
  const isWide = useMediaQuery("(min-width: 1024px)");
  // the list to choose a document from, in place of the side panel
  const [picking, setPicking] = useState(false);

  // one side panel at a time: the list of documents, a document (from the URL) or a code block
  const hasSidePanel = !!artifactId || !!codeFile || picking;

  // a chat with nothing in it yet (not one still loading, or one that failed to load)
  const isEmpty = !loadError && !loading && messages.length === 0;

  function handleEdit(editMessageId: string, text: string) {
    setCodeFile(null);
    onSend({ text, editMessageId });
  }

  function handleOpenFile(file: PanelFile) {
    setPicking(false);
    if (artifactId) onCloseArtifact();
    setCodeFile(file);
  }

  function handleOpenArtifact(id: string) {
    setPicking(false);
    setCodeFile(null);
    onOpenArtifact(id);
  }

  function handleChooseArtifact() {
    setCodeFile(null);
    setPicking(true);
  }

  function handleCloseSidePanel() {
    setPicking(false);
    setCodeFile(null);
    if (artifactId) onCloseArtifact();
  }

  function handleSheetOpenChange(open: boolean) {
    if (!open) handleCloseSidePanel();
  }

  function handleLayoutChanged(layout: Layout) {
    // only while the side panel is there; the chat alone is always 100
    if (layout.side) setPanelSize(Math.round(layout.side));
  }

  const sidePanel = picking ? (
    <ArtifactPicker chatId={chatId} onPick={handleOpenArtifact} onClose={() => setPicking(false)} />
  ) : artifactId ? (
    <ArtifactView
      id={artifactId}
      variant="panel"
      onClose={handleCloseSidePanel}
      assistantEdit={assistantEdit}
      onAssistantEditDone={onAssistantEditDone}
    />
  ) : codeFile ? (
    <FilePanel file={codeFile} onClose={handleCloseSidePanel} />
  ) : null;

  return (
    <>
      <Group
        orientation="horizontal"
        // the library's own `height: 100%` would beat a class, and the page has no height to take a percent of
        style={{ height: "calc(100svh - 3.5rem)" }}
        onLayoutChanged={handleLayoutChanged}
      >
        <Panel id="chat" minSize="30%" style={{ overflow: "hidden" }}>
          <div className="flex h-full min-h-0 min-w-0 flex-col">
            <ChatHeader title={title} onChooseArtifact={handleChooseArtifact} />
            {/* one column for the messages and the box: with no messages it sits in the middle of the page */}
            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col",
                isEmpty && "justify-center overflow-y-auto",
              )}
            >
              {loadError ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                  <p role="alert">{loadError}</p>
                  <Button onClick={onNew}>New chat</Button>
                </div>
              ) : loading ? (
                <div className="flex-1 p-6">
                  <Skeleton className="mx-auto h-32 w-full max-w-3xl" aria-label="Loading chat" />
                </div>
              ) : messages.length === 0 ? (
                <EmptyHeading />
              ) : (
                <MessageList
                  messages={messages}
                  busy={streaming}
                  onEdit={handleEdit}
                  onRetry={onRetry}
                  onOpenFile={handleOpenFile}
                  artifactId={artifactId}
                  onOpenArtifact={handleOpenArtifact}
                  onAnswer={(text) => onSend({ text })}
                />
              )}
              {loadError ? null : (
                <Composer
                  key={seed.count}
                  seed={seed.text}
                  streaming={streaming}
                  disabled={loading}
                  error={sendError}
                  focus={focus}
                  onDropFocus={onDropFocus}
                  choice={choice}
                  tall={isEmpty}
                  onSend={onSend}
                  onStop={onStop}
                />
              )}
              {isEmpty ? (
                <EmptySuggestions onUse={(text) => setSeed({ text, count: seed.count + 1 })} />
              ) : null}
            </div>
          </div>
        </Panel>
        {hasSidePanel && isWide ? (
          <>
            <Separator className="w-px bg-border transition-colors hover:bg-ring data-[separator=active]:bg-ring" />
            <Panel
              id="side"
              defaultSize={`${panelSize}%`}
              minSize="25%"
              maxSize="70%"
              style={{ overflow: "hidden" }}
            >
              <div className="flex h-full min-h-0 flex-col bg-sidebar">{sidePanel}</div>
            </Panel>
          </>
        ) : null}
      </Group>
      {/* too narrow for two columns: the panel covers the page */}
      <Sheet open={hasSidePanel && !isWide} onOpenChange={handleSheetOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="data-[side=right]:w-full data-[side=right]:sm:max-w-full"
        >
          <SheetTitle className="sr-only">Side panel</SheetTitle>
          <div className="flex min-h-0 flex-1 flex-col bg-sidebar">{sidePanel}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
