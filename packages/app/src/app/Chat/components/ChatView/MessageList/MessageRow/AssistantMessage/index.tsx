import type { ChatMessage } from "@/api/chat/models";
import type { PanelFile } from "@/app/Chat/models";
import { FileChip } from "@/app/Chat/components/ChatView/MessageList/MessageRow/UserMessage/AttachmentGrid";
import { Markdown } from "@/containers/Markdown";
import { hasOpenWidget } from "@/containers/Markdown/service";
import { useBrowserApprovals } from "@/hooks/useBrowserApprovals";
import { isPicture } from "@/utilities/attachments";
import { isWriting } from "@/utilities/chat";
import { ArtifactCard } from "./ArtifactCard";
import { BrowserApproval } from "./BrowserApproval";
import { BrowserPreview } from "./BrowserPreview";
import { GeneratedImage } from "./GeneratedImage";
import { MemoryChanges } from "@/containers/MemoryChanges";
import { changesOf } from "@/containers/MemoryChanges/service";
import { MessageActions } from "./MessageActions";
import { QuestionCard } from "./QuestionCard";
import { ReviewStatus } from "./ReviewStatus";
import { Thinking } from "./Thinking";
import { WritingIndicator } from "./WritingIndicator";
import { useT } from "@/i18n";
import type { TextKey } from "@/i18n/models";

interface AssistantMessageProps {
  message: ChatMessage;
  canRetry: boolean;
  onRetry: (assistantMessageId: string) => void;
  onOpenFile: (file: PanelFile) => void;
  /** The document open in the side panel. */
  artifactId: string | undefined;
  onOpenArtifact: (id: string) => void;
  /** The user's reply to this message's question: undefined while it is not answered. */
  answer: string | undefined;
  /** No choice can be sent while a reply is being written. */
  busy: boolean;
  onAnswer: (text: string) => void;
  /** Set for the latest reply while a message can be sent: its widgets may send one. */
  onWidgetSend?: (text: string) => void;
}

const NOTES: Partial<Record<ChatMessage["status"], TextKey>> = {
  stopped: "chat:messages.stopped",
  failed: "chat:messages.failed",
};

export function AssistantMessage({
  message,
  canRetry,
  onRetry,
  onOpenFile,
  artifactId,
  onOpenArtifact,
  answer,
  busy,
  onAnswer,
  onWidgetSend,
}: AssistantMessageProps) {
  const { t } = useT();
  const streaming = isWriting(message);
  const note = NOTES[message.status];
  const calls = message.toolCalls ?? [];
  const thinking = message.thinking ?? "";
  const artifacts = message.artifacts ?? [];
  const hasContent = message.content.length > 0;
  const reviewing =
    streaming && calls.some((call) => call.tool === "review_answer" && call.status === "running");
  // the one duck: at the end of the text, unless a step, the review or a widget being built has it
  const toolRunning = streaming && calls.some((call) => call.status === "running");
  const writing = streaming && hasContent && !reviewing && !hasOpenWidget(message.content);
  // an .svg is offered as a file to download, never drawn, whatever kind the server gave it
  const images = message.attachments.filter(isPicture);
  const files = message.attachments.filter((attachment) => !isPicture(attachment));

  // the clicks and typing of this reply that wait for the user
  const approvals = useBrowserApprovals((state) => state.approvals).filter(
    (approval) => approval.messageId === message.id,
  );

  const memory = changesOf(message.memory, message.memorySuggestions ?? undefined);

  function handleRetry() {
    onRetry(message.id);
  }

  return (
    <div className="flex items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {calls.length > 0 || thinking || (streaming && !hasContent) ? (
          <Thinking
            calls={calls}
            thinking={thinking}
            active={streaming}
            hasContent={hasContent}
            quiet={reviewing}
          />
        ) : null}
        <BrowserPreview messageId={message.id} streaming={streaming} />
        {hasContent ? (
          <Markdown
            onOpenFile={onOpenFile}
            widgets
            className="text-chat"
            streaming={streaming}
            onWidgetSend={onWidgetSend}
          >
            {message.content}
          </Markdown>
        ) : null}
        {approvals.map((approval) => (
          <BrowserApproval key={approval.id} approval={approval} />
        ))}
        <ReviewStatus reviewing={reviewing} adjusted={!!message.revised} />
        {message.question && message.question.options.length === 0 && !streaming ? (
          // a question without options (a Claude agent asking in the terminal): the text, and the user types the answer
          <p className="max-h-64 overflow-auto rounded-2xl border border-edge bg-card px-4 py-2.5 break-words whitespace-pre-wrap">
            {message.question.question}
          </p>
        ) : null}
        {message.question && message.question.options.length > 0 && !streaming ? (
          <QuestionCard
            options={message.question.options}
            answer={answer}
            disabled={busy}
            onAnswer={onAnswer}
          />
        ) : null}
        {artifacts.map((artifact) => (
          <ArtifactCard
            key={artifact.id}
            artifact={artifact}
            active={artifact.id === artifactId}
            onOpen={onOpenArtifact}
          />
        ))}
        {images.map((image) => (
          <GeneratedImage key={image.id} image={image} />
        ))}
        {files.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {files.map((file) => (
              <FileChip key={file.id} file={file} />
            ))}
          </div>
        ) : null}
        {writing ? <WritingIndicator toolRunning={toolRunning} /> : null}
        {note ? <p className="text-muted-foreground">{t(note)}</p> : null}
        {memory.length > 0 ? <MemoryChanges scope={message.id} changes={memory} /> : null}
        {streaming ? null : (
          <MessageActions
            content={message.content}
            canRetry={canRetry}
            onRetry={handleRetry}
            createdAt={message.createdAt}
            completedAt={message.completedAt}
            inputTokens={message.inputTokens}
            outputTokens={message.outputTokens}
          />
        )}
      </div>
    </div>
  );
}
