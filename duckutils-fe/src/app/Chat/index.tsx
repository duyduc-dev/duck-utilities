import { useState } from "react";
import { ApiError } from "@/lib/http";
import { ChatView } from "@/app/Chat/components/ChatView";
import { MODEL_STORAGE_KEY } from "@/app/Chat/constants";
import { failureOf } from "@/app/Chat/service";
import { isWriting } from "@/utilities/chat";
import type { ModelChoice, SendInput } from "@/app/Chat/models";
import { useChatStream } from "@/hooks/useChatStream";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useChat } from "@/queries/chat/detail";
import { useCreateChat } from "@/queries/chat/create";
import { useModels } from "@/queries/chat/models";

interface ChatPageProps {
  /** The open chat; none means a new one, created with the first message. */
  chatId: string | undefined;
  /** The document open in the side panel. */
  artifactId: string | undefined;
  onOpen: (id: string) => void;
  onNew: () => void;
  onOpenArtifact: (id: string) => void;
  onCloseArtifact: () => void;
}

export function ChatPage({
  chatId,
  artifactId,
  onOpen,
  onNew,
  onOpenArtifact,
  onCloseArtifact,
}: ChatPageProps) {
  // a document the assistant just made opens beside the chat
  const stream = useChatStream(chatId, (artifact) => onOpenArtifact(artifact.id));
  const createChat = useCreateChat();
  const chat = useChat(chatId);
  const models = useModels();
  const [storedModel, setStoredModel] = useLocalStorage<string | null>(MODEL_STORAGE_KEY, null);
  const [sendError, setSendError] = useState("");

  const modelList = models.data ?? [];
  const choice: ModelChoice = {
    models: modelList,
    selected: modelList.find((model) => model.id === storedModel) ?? modelList[0],
    onPick: setStoredModel,
  };

  const handleSend = async ({ text, attachments, editMessageId }: SendInput) => {
    if (!choice.selected) return;
    const selected = choice.selected;
    setSendError("");
    setSendError(
      await failureOf(async () => {
        let id = chatId;
        if (!id) {
          id = (await createChat.mutateAsync()).id;
          onOpen(id);
        }
        void stream.send(id, {
          content: text,
          modelId: selected.id,
          attachmentIds: attachments?.map((attachment) => attachment.id),
          attachments,
          editMessageId,
        });
      }),
    );
  };

  const handleRetry = (assistantMessageId: string) => {
    if (chatId) void stream.regenerate(chatId, assistantMessageId, choice.selected?.id);
  };

  const handleStop = () => {
    if (chatId) void stream.stop(chatId);
  };

  const messages = chat.data?.messages ?? [];
  const missing = chat.error instanceof ApiError && chat.error.httpStatus === 404;
  const loadError = chat.error ? (missing ? "This chat was not found." : chat.error.message) : "";

  return (
    <ChatView
      title={chat.data?.title ?? "New chat"}
      messages={messages}
      loadError={loadError}
      loading={!!chatId && chat.isPending}
      streaming={stream.streamingChatId !== null || messages.some(isWriting)}
      sendError={sendError || stream.error}
      artifactId={artifactId}
      choice={choice}
      onSend={(input) => void handleSend(input)}
      onStop={handleStop}
      onRetry={handleRetry}
      onNew={onNew}
      onOpenArtifact={onOpenArtifact}
      onCloseArtifact={onCloseArtifact}
    />
  );
}
