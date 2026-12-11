import { useState } from "react";
import { ApiError } from "@/lib/http";
import type { ArtifactRef } from "@/api/artifacts/models";
import { ChatView } from "@/app/Chat/components/ChatView";
import { MODEL_STORAGE_KEY } from "@/app/Chat/constants";
import { failureOf } from "@/app/Chat/service";
import { isWriting } from "@/utilities/chat";
import { flushArtifact } from "@/utilities/artifactSessions";
import type { AssistantEdit } from "@/containers/ArtifactView/models";
import type { ModelChoice, SendInput } from "@/app/Chat/models";
import { useChatStream } from "@/hooks/useChatStream";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useArtifact } from "@/queries/artifacts/detail";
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
  const [assistantEdit, setAssistantEdit] = useState<AssistantEdit | null>(null);

  function handleArtifact(artifact: ArtifactRef) {
    // a document the assistant just made or changed opens beside the chat
    onOpenArtifact(artifact.id);
    if (artifact.action !== "updated" || artifact.versionBefore == null) return;

    // changed twice in one reply is one change to undo: it goes back to where the reply started
    const versionBefore =
      assistantEdit?.artifactId === artifact.id && assistantEdit.versionAfter === artifact.versionBefore
        ? assistantEdit.versionBefore
        : artifact.versionBefore;
    setAssistantEdit({
      artifactId: artifact.id,
      versionBefore,
      versionAfter: artifact.version,
    });
  }

  const stream = useChatStream(chatId, handleArtifact);
  const createChat = useCreateChat();
  const chat = useChat(chatId);
  const models = useModels();
  const [storedModel, setStoredModel] = useLocalStorage<string | null>(MODEL_STORAGE_KEY, null);
  const [sendError, setSendError] = useState("");
  // the document the user took out of the message, until another one is opened
  const [dismissedFocus, setDismissedFocus] = useState<string | null>(null);

  // messages are about the open document, unless the user took it off with the chip
  const focusId = artifactId && artifactId !== dismissedFocus ? artifactId : undefined;
  const focusedArtifact = useArtifact(focusId);
  const focus = focusId ? { id: focusId, title: focusedArtifact.data?.title ?? "document" } : null;

  const modelList = models.data ?? [];
  const choice: ModelChoice = {
    models: modelList,
    selected: modelList.find((model) => model.id === storedModel) ?? modelList[0],
    onPick: setStoredModel,
  };

  const handleSend = async ({
    text,
    attachments,
    editMessageId,
    mentionedIds,
    selection,
  }: SendInput) => {
    if (!choice.selected) return;
    const selected = choice.selected;
    setSendError("");
    setSendError(
      await failureOf(async () => {
        // what is typed in the open document is saved first, so the assistant works on what the user sees
        if (artifactId && !(await flushArtifact(artifactId))) {
          throw new Error("Your changes to the document are not saved yet. Try again in a moment.");
        }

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
          artifactContext:
            focusId || mentionedIds
              ? { artifactId: focusId, selection: focusId ? selection : undefined, mentionedIds }
              : undefined,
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
      chatId={chatId}
      title={chat.data?.title ?? "New chat"}
      messages={messages}
      loadError={loadError}
      loading={!!chatId && chat.isPending}
      streaming={stream.streamingChatId !== null || messages.some(isWriting)}
      sendError={sendError || stream.error}
      artifactId={artifactId}
      focus={focus}
      onDropFocus={() => setDismissedFocus(artifactId ?? null)}
      assistantEdit={assistantEdit}
      onAssistantEditDone={() => setAssistantEdit(null)}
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
