import { useState } from "react";
import type { ChatMessage } from "@/api/chat/models";
import { ChatHeader } from "@/app/Chat/components/ChatHeader";
import { Composer } from "@/app/Chat/components/Composer";
import { EmptyState } from "@/app/Chat/components/EmptyState";
import { FilePanel } from "@/app/Chat/components/FilePanel";
import { MessageList } from "@/app/Chat/components/MessageList";
import type { ModelChoice, PanelFile, SendInput } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { Skeleton } from "@/components/Skeleton";

interface ChatViewProps {
  title: string;
  messages: ChatMessage[];
  /** Why the chat cannot be shown (not found, network), if so. */
  loadError: string;
  loading: boolean;
  streaming: boolean;
  sendError: string;
  choice: ModelChoice;
  onSend: (input: SendInput) => void;
  onStop: () => void;
  onRetry: (assistantMessageId: string) => void;
  onNew: () => void;
}

export function ChatView({
  title,
  messages,
  loadError,
  loading,
  streaming,
  sendError,
  choice,
  onSend,
  onStop,
  onRetry,
  onNew,
}: ChatViewProps) {
  const [panel, setPanel] = useState<PanelFile | null>(null);
  const [seed, setSeed] = useState({ text: "", count: 0 });

  const handleEdit = (editMessageId: string, text: string) => {
    setPanel(null);
    onSend({ text, editMessageId });
  };

  return (
    <div className="flex h-[calc(100svh-3.5rem)] min-h-0 flex-col lg:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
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
            onOpenFile={setPanel}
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
      {panel ? <FilePanel file={panel} onClose={() => setPanel(null)} /> : null}
    </div>
  );
}
