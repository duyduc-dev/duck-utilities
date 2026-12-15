import { useRef, useState } from "react";
import { Group, Panel, Separator, type Layout } from "react-resizable-panels";
import type { ChatMessage } from "@/api/chat/models";
import type { LimitReached } from "@/api/usage/models";
import { ChatHeader } from "@/app/Chat/components/ChatHeader";
import { Composer } from "@/app/Chat/components/Composer";
import type { ComposerHandle } from "@/app/Chat/components/Composer/models";
import { EmptySuggestions } from "@/app/Chat/components/EmptyState";
import { MessageList } from "@/app/Chat/components/MessageList";
import { DEFAULT_PANEL_SIZE, PANEL_SIZE_STORAGE_KEY } from "@/app/Chat/constants";
import type { History, ModelChoice, PanelFile, SendInput } from "@/app/Chat/models";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/Sheet";
import type { AssistantEdit } from "@/containers/ArtifactView/models";
import type { BrowserConnection } from "@/hooks/useBrowserConnection";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { ChatBody } from "./ChatBody";
import { SidePanel } from "./SidePanel";
import { useT } from "@/i18n";
import type { Message } from "@/utilities/message";

interface ChatViewProps {
  /** The open chat; none for a new one. */
  chatId: string | undefined;
  title: string;
  messages: ChatMessage[];
  history: History;
  /** Why the chat cannot be shown (not found, network), if so. */
  loadError: Message;
  loading: boolean;
  streaming: boolean;
  sendError: Message;
  /** The used-up limit that refused the last message. */
  limit: LimitReached | null;
  /** Offered with the error when the message can safely be sent again. */
  onRetrySend?: () => void;
  /** The document open in the side panel. */
  artifactId: string | undefined;
  /** The document the next message is about, shown as a chip above the box; null when none. */
  focus: { id: string; title: string } | null;
  onDropFocus: () => void;
  /** The last change the assistant made to the open document, which Undo can take back. */
  assistantEdit: AssistantEdit | null;
  onAssistantEditDone: () => void;
  choice: ModelChoice;
  browser: BrowserConnection;
  onSend: (input: SendInput) => void;
  /** A message a widget of the latest reply sends for the user. */
  onWidgetSend: (text: string) => void;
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
  history,
  loadError,
  loading,
  streaming,
  sendError,
  limit,
  onRetrySend,
  artifactId,
  focus,
  onDropFocus,
  assistantEdit,
  onAssistantEditDone,
  choice,
  browser,
  onSend,
  onWidgetSend,
  onStop,
  onRetry,
  onNew,
  onOpenArtifact,
  onCloseArtifact,
}: ChatViewProps) {
  const { t } = useT();
  const [codeFile, setCodeFile] = useState<PanelFile | null>(null);
  // the composer cannot send while a file is uploading, so neither can a widget
  const uploading = useRef(false);
  const composer = useRef<ComposerHandle>(null);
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

  // what was typed outside the box goes into it when a limit refuses it
  function giveBack(text: string) {
    composer.current?.giveBack(text);
  }

  function handleEdit(editMessageId: string, text: string) {
    setCodeFile(null);
    onSend({ text, editMessageId, onLimited: () => giveBack(text) });
  }

  function handleAnswer(text: string) {
    onSend({ text, onLimited: () => giveBack(text) });
  }

  function handleWidgetSend(text: string) {
    if (!uploading.current) onWidgetSend(text);
  }

  function handleUploadingChange(value: boolean) {
    uploading.current = value;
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

  const sidePanel = (
    <SidePanel
      chatId={chatId}
      picking={picking}
      artifactId={artifactId}
      codeFile={codeFile}
      assistantEdit={assistantEdit}
      onAssistantEditDone={onAssistantEditDone}
      onPickArtifact={handleOpenArtifact}
      onClosePicker={() => setPicking(false)}
      onClose={handleCloseSidePanel}
    />
  );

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
              <ChatBody
                loadError={loadError}
                loading={loading}
                empty={messages.length === 0}
                onNew={onNew}
              >
                <MessageList
                  key={chatId}
                  messages={messages}
                  history={history}
                  busy={streaming}
                  onEdit={handleEdit}
                  onRetry={onRetry}
                  onOpenFile={handleOpenFile}
                  artifactId={artifactId}
                  onOpenArtifact={handleOpenArtifact}
                  onAnswer={handleAnswer}
                  onWidgetSend={handleWidgetSend}
                />
              </ChatBody>
              {loadError ? null : (
                <Composer
                  key={seed.count}
                  ref={composer}
                  seed={seed.text}
                  streaming={streaming}
                  disabled={loading}
                  error={sendError}
                  limit={limit}
                  onRetryError={onRetrySend}
                  focus={focus}
                  onDropFocus={onDropFocus}
                  choice={choice}
                  browser={browser}
                  tall={isEmpty}
                  onSend={onSend}
                  onStop={onStop}
                  onUploadingChange={handleUploadingChange}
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
          <SheetTitle className="sr-only">{t("chat:sidePanel")}</SheetTitle>
          <div className="flex min-h-0 flex-1 flex-col bg-sidebar">{sidePanel}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
