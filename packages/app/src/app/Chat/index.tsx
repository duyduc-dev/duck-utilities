import { useRef, useState } from "react";
import { ApiError } from "@/lib/http";
import type { ArtifactRef } from "@/api/artifacts/models";
import { ChatView } from "@/app/Chat/components/ChatView";
import { MODEL_STORAGE_KEY } from "@/app/Chat/constants";
import { buildAssistantEdit, failureOf, pickModel } from "@/app/Chat/service";
import { chatTitle, isWriting, PENDING_USER_ID } from "@/utilities/chat";
import { saveDraft } from "@/utilities/draft";
import { sayError, UserError } from "@/utilities/errorText";
import { flushArtifact } from "@/utilities/artifactSessions";
import type { AssistantEdit } from "@/containers/ArtifactView/models";
import type { History, ModelChoice, SendInput } from "@/app/Chat/models";
import { useBrowserConnection } from "@/hooks/useBrowserConnection";
import { useRestoredBrowserCards } from "@/hooks/useRestoredBrowserCards";
import { useChatStream } from "@/hooks/useChatStream";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useArtifact } from "@/queries/artifacts/detail";
import { useChat } from "@/queries/chat/detail";
import { useCreateChat } from "@/queries/chat/create";
import { useModels } from "@/queries/chat/models";
import { useClaudeAgentEnabled } from "@/queries/featureFlags";
import { useOlderMessages } from "@/queries/chat/older";
import { useT } from "@/i18n";
import type { Message } from "@/utilities/message";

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
  const { t } = useT();
  const [assistantEdit, setAssistantEdit] = useState<AssistantEdit | null>(null);

  const stream = useChatStream(chatId, handleArtifact);
  const browser = useBrowserConnection(chatId);
  useRestoredBrowserCards(chatId);
  const createChat = useCreateChat();
  const chat = useChat(chatId);
  const models = useModels();
  const older = useOlderMessages(chatId);
  const [storedModel, setStoredModel] = useLocalStorage<string | null>(MODEL_STORAGE_KEY, null);
  const [sendError, setSendError] = useState<Message>("");
  // a message that failed before it could be sent at all
  const [unsent, setUnsent] = useState<SendInput | null>(null);
  // a message on its way, before its reply starts to arrive
  const sending = useRef(false);
  // the document the user took out of the message, until another one is opened
  const [dismissedFocus, setDismissedFocus] = useState<string | null>(null);

  // messages are about the open document, unless the user took it off with the chip
  const focusId = artifactId && artifactId !== dismissedFocus ? artifactId : undefined;
  const focusedArtifact = useArtifact(focusId);
  const focus = focusId
    ? { id: focusId, title: focusedArtifact.data?.title ?? t("chat:document") }
    : null;

  const claudeAgent = useClaudeAgentEnabled();
  // with the flag off the Claude models are not listed, and a stored one falls back to the default
  const modelList = (models.data ?? []).filter(
    (model) => claudeAgent || model.provider !== "claude",
  );
  const choice: ModelChoice = {
    models: modelList,
    selected: pickModel(modelList, storedModel),
    onPick: setStoredModel,
  };
  const messages = chat.data?.messages ?? [];
  const streaming = stream.streamingChatId !== null || messages.some(isWriting);
  const missing = chat.error instanceof ApiError && chat.error.httpStatus === 404;
  // a chat already on screen stays there when reading it again fails
  const loadError =
    chat.error && !chat.data ? (missing ? "chat:notFound" : sayError(chat.error)) : "";

  const history: History = {
    hasMore: !!chat.data?.hasMoreMessages,
    loading: older.loading,
    failed: older.failed,
    onLoad: () => {
      const oldest = messages[0]?.id;
      // a message still on its way has no id the server knows
      if (oldest && oldest !== PENDING_USER_ID) older.load(oldest);
    },
  };

  function handleArtifact(artifact: ArtifactRef) {
    // a document the assistant just made or changed opens beside the chat
    onOpenArtifact(artifact.id);
    if (artifact.action !== "updated" || artifact.versionBefore == null) return;
    setAssistantEdit(buildAssistantEdit(assistantEdit, artifact, artifact.versionBefore));
  }

  const handleSend = async (input: SendInput) => {
    const { text, attachments, editMessageId, mentionedIds, selection, onLimited } = input;
    if (!choice.selected) return;
    const selected = choice.selected;
    // asked now: the answer to a ping can change while the chat is created
    const browserOn = browser.connected;
    sending.current = true;
    setSendError("");
    setUnsent(null);
    stream.clearError();
    // kept until the server has it: a sign-in that ended would otherwise take it away
    saveDraft("unsent", text);
    const failed = await failureOf(async () => {
      // what is typed in the open document is saved first, so the assistant works on what the user sees
      if (artifactId && !(await flushArtifact(artifactId))) {
        throw new UserError("chat:unsavedDocument");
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
        browserConnected: browserOn || undefined,
        onLimited,
        artifactContext:
          focusId || mentionedIds
            ? { artifactId: focusId, selection: focusId ? selection : undefined, mentionedIds }
            : undefined,
      });
    });
    setSendError(failed);
    if (failed) setUnsent(input);
    sending.current = false;
  };

  const handleWidgetSend = (text: string) => {
    if (sending.current || streaming || !chat.data || !choice.selected) return;
    void handleSend({ text });
  };

  const handleRetry = (assistantMessageId: string) => {
    if (chatId)
      void stream.regenerate(
        chatId,
        assistantMessageId,
        choice.selected?.id,
        browser.connected || undefined,
      );
  };

  const handleStop = () => {
    if (chatId) void stream.stop(chatId);
  };

  const retryUnsent = unsent ? () => void handleSend(unsent) : undefined;

  return (
    <ChatView
      chatId={chatId}
      title={chat.data ? chatTitle(chat.data.title, t) : t("chat:newChat")}
      messages={messages}
      history={history}
      loadError={loadError}
      loading={!!chatId && chat.isPending}
      streaming={streaming}
      sendError={sendError || stream.error}
      limit={stream.limit}
      onRetrySend={sendError ? retryUnsent : (stream.retry ?? undefined)}
      artifactId={artifactId}
      focus={focus}
      onDropFocus={() => setDismissedFocus(artifactId ?? null)}
      assistantEdit={assistantEdit}
      onAssistantEditDone={() => setAssistantEdit(null)}
      choice={choice}
      browser={browser}
      onSend={(input) => void handleSend(input)}
      onWidgetSend={handleWidgetSend}
      onStop={handleStop}
      onRetry={handleRetry}
      onNew={onNew}
      onOpenArtifact={onOpenArtifact}
      onCloseArtifact={onCloseArtifact}
    />
  );
}
