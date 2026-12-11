import { useState } from "react";
import { Group, Panel, Separator, type Layout } from "react-resizable-panels";
import type { ChatMessage } from "@/api/chat/models";
import { ChatHeader } from "@/app/Chat/components/ChatHeader";
import { Composer } from "@/app/Chat/components/Composer";
import { EmptyState } from "@/app/Chat/components/EmptyState";
import { FilePanel } from "@/app/Chat/components/FilePanel";
import { MessageList } from "@/app/Chat/components/MessageList";
import { DEFAULT_PANEL_SIZE, PANEL_SIZE_STORAGE_KEY } from "@/app/Chat/constants";
import type { ModelChoice, PanelFile, SendInput } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { Sheet, SheetContent, SheetTitle } from "@/components/Sheet";
import { Skeleton } from "@/components/Skeleton";
import { ArtifactView } from "@/containers/ArtifactView";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useMediaQuery } from "@/hooks/useMediaQuery";

interface ChatViewProps {
  title: string;
  messages: ChatMessage[];
  /** Why the chat cannot be shown (not found, network), if so. */
  loadError: string;
  loading: boolean;
  streaming: boolean;
  sendError: string;
  /** The document open in the side panel. */
  artifactId: string | undefined;
  choice: ModelChoice;
  onSend: (input: SendInput) => void;
  onStop: () => void;
  onRetry: (assistantMessageId: string) => void;
  onNew: () => void;
  onOpenArtifact: (id: string) => void;
  onCloseArtifact: () => void;
}

export function ChatView({
  title,
  messages,
  loadError,
  loading,
  streaming,
  sendError,
  artifactId,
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

  // one side panel at a time: a document (from the URL) or a code block
  const hasSidePanel = !!artifactId || !!codeFile;

  function handleEdit(editMessageId: string, text: string) {
    setCodeFile(null);
    onSend({ text, editMessageId });
  }

  function handleOpenFile(file: PanelFile) {
    if (artifactId) onCloseArtifact();
    setCodeFile(file);
  }

  function handleOpenArtifact(id: string) {
    setCodeFile(null);
    onOpenArtifact(id);
  }

  function handleCloseSidePanel() {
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

  const sidePanel = artifactId ? (
    <ArtifactView id={artifactId} variant="panel" onClose={handleCloseSidePanel} />
  ) : codeFile ? (
    <FilePanel file={codeFile} onClose={handleCloseSidePanel} />
  ) : null;

  return (
    <>
      <Group
        orientation="horizontal"
        className="h-[calc(100svh-3.5rem)]"
        onLayoutChanged={handleLayoutChanged}
      >
        <Panel id="chat" minSize="30%">
          <div className="flex h-full min-h-0 min-w-0 flex-col">
            <ChatHeader title={title} />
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
              <EmptyState onUse={(text) => setSeed({ text, count: seed.count + 1 })} />
            ) : (
              <MessageList
                messages={messages}
                busy={streaming}
                onEdit={handleEdit}
                onRetry={onRetry}
                onOpenFile={handleOpenFile}
                artifactId={artifactId}
                onOpenArtifact={handleOpenArtifact}
              />
            )}
            {loadError ? null : (
              <Composer
                key={seed.count}
                seed={seed.text}
                streaming={streaming}
                disabled={loading}
                error={sendError}
                choice={choice}
                onSend={onSend}
                onStop={onStop}
              />
            )}
          </div>
        </Panel>
        {hasSidePanel && isWide ? (
          <>
            <Separator className="w-px bg-border transition-colors hover:bg-ring data-[separator=active]:bg-ring" />
            <Panel id="side" defaultSize={`${panelSize}%`} minSize="25%" maxSize="70%">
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
