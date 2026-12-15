import type { Dayjs } from "dayjs";
import { dateLocale } from "@/utilities/date";
import dayjs from "@/lib/dayjs";
import type {
  Attachment,
  Chat,
  ChatEvent,
  ChatMessage,
  ChatSummary,
  MessagePage,
  ToolCall,
} from "@/api/chat/models";
import type { Translate } from "@/i18n/models";
import type { ChatGroup, ChatSection } from "./models";

/** The title the server gives a chat that has none yet; shown in the reader's language. */
const UNTITLED_CHAT = "New chat"; // i18n-ignore

export const PENDING_USER_ID = "pending-user";
export const PENDING_ASSISTANT_ID = "pending-assistant";

const GROUP_ORDER: ChatGroup[] = [
  "common:date.today",
  "common:date.yesterday",
  "common:date.previousWeek",
  "common:date.older",
];

const MINUTE_MS = 60 * 1000;

function groupOf(iso: string, now: Dayjs): ChatGroup {
  const today = now.startOf("day");
  const time = dayjs(iso);
  if (!time.isBefore(today)) return "common:date.today";
  if (!time.isBefore(today.subtract(1, "day"))) return "common:date.yesterday";
  if (!time.isBefore(today.subtract(7, "day"))) return "common:date.previousWeek";
  return "common:date.older";
}

/** The server's newest-first list, split into dated sections (empty ones left out). */
export function groupChats(chats: ChatSummary[], now = dayjs()): ChatSection[] {
  return GROUP_ORDER.map((label) => ({
    label,
    chats: chats.filter((chat) => groupOf(chat.updatedAt, now) === label),
  })).filter((section) => section.chats.length > 0);
}

export const chatTitle = (title: string, t: Translate) =>
  title === UNTITLED_CHAT ? t("chat:newChat") : title;

/** A reply is still being written, here or (after a reload) on the server. */
export const isWriting = (message: ChatMessage) =>
  message.status === "streaming" || message.status === "running";

/** A message from the server with `attachments` and `artifacts` always arrays (older builds sent `attachment: null`). */
export function normalizeMessage(message: ChatMessage): ChatMessage {
  const { attachments, artifacts } = message as Partial<ChatMessage>;
  return {
    ...message,
    attachments: Array.isArray(attachments) ? attachments : [],
    artifacts: Array.isArray(artifacts) ? artifacts : [],
  };
}

export function pendingMessage(
  id: string,
  role: ChatMessage["role"],
  content: string,
  attachments: Attachment[] = [],
): ChatMessage {
  return {
    id,
    role,
    content,
    attachments,
    status: role === "assistant" ? "streaming" : "completed",
    createdAt: dayjs().toISOString(),
  };
}

/** `saved` with what was only shown while it was written, which the server does not store. */
function keepLiveParts(shown: ChatMessage, saved: ChatMessage): ChatMessage {
  return {
    ...saved,
    ...(shown.toolCalls && !saved.toolCalls ? { toolCalls: shown.toolCalls } : {}),
    ...(shown.thinking && !saved.thinking ? { thinking: shown.thinking } : {}),
    ...(shown.revised ? { revised: true } : {}),
    ...(shown.memory && !saved.memory ? { memory: shown.memory } : {}),
  };
}

/**
 * A chat as just read from the server, which holds its newest messages only, joined to the older ones already
 * loaded. Those are dropped when the two no longer meet (rewritten or far behind): scrolling up loads them again.
 */
export function mergeChat(shown: Chat | undefined, next: Chat): Chat {
  if (!shown) return next;
  const known = new Map(shown.messages.map((message) => [message.id, message]));
  const at = shown.messages.findIndex((message) => message.id === next.messages[0]?.id);
  const older = next.hasMoreMessages && at > 0 ? shown.messages.slice(0, at) : [];
  return {
    ...next,
    messages: [
      ...older,
      ...next.messages.map((message) => {
        const before = known.get(message.id);
        return before ? keepLiveParts(before, message) : message;
      }),
    ],
    hasMoreMessages: older.length > 0 ? shown.hasMoreMessages : next.hasMoreMessages,
  };
}

/** `chat` with the page before its oldest message; unchanged if that is no longer the oldest. */
export function prependOlder(chat: Chat, before: string, page: MessagePage): Chat {
  if (chat.messages[0]?.id !== before) return chat;
  return { ...chat, messages: [...page.items, ...chat.messages], hasMoreMessages: page.hasMore };
}

/** Messages before the one with this id (all of them if it is not found). */
export function messagesBefore(messages: ChatMessage[], id: string): ChatMessage[] {
  const at = messages.findIndex((message) => message.id === id);
  return at === -1 ? messages : messages.slice(0, at);
}

/** The messages with `change` made to the reply being received. */
function updateStreaming(messages: ChatMessage[], change: (message: ChatMessage) => ChatMessage) {
  return messages.map((message) => (message.status === "streaming" ? change(message) : message));
}

/** The messages after one stream event. */
export function applyEvent(messages: ChatMessage[], event: ChatEvent): ChatMessage[] {
  switch (event.type) {
    case "message_started":
      return messages.map((message) => {
        if (message.id === PENDING_USER_ID && event.userMessage)
          return normalizeMessage(event.userMessage);
        if (message.id === PENDING_ASSISTANT_ID)
          return { ...message, id: event.assistantMessageId };
        return message;
      });
    case "delta":
      return updateStreaming(messages, (message) => ({
        ...message,
        content: message.content + event.text,
      }));
    case "revised":
      return updateStreaming(messages, (message) => ({
        ...message,
        content: event.text,
        revised: true,
      }));
    case "tool_call":
      return updateStreaming(messages, (message) => ({
        ...message,
        toolCalls: [
          ...(message.toolCalls ?? []),
          {
            id: `${message.id}-tool-${(message.toolCalls ?? []).length}`,
            tool: event.tool,
            args: event.args,
            status: "running",
          },
        ],
      }));
    case "tool_result":
      return updateStreaming(messages, (message) => {
        // Tools run one after another: the result belongs to the first one still running.
        const calls = message.toolCalls ?? [];
        const at = calls.findIndex((call) => call.tool === event.tool && call.status === "running");
        if (at === -1) return message;
        return {
          ...message,
          toolCalls: calls.map((call, index) =>
            index === at
              ? { ...call, status: event.ok ? "done" : "failed", result: event.result }
              : call,
          ),
        };
      });
    case "tool_step":
      return updateStreaming(messages, (message) => {
        // Tools run one after another: the steps belong to the first call of this tool still running.
        const calls = message.toolCalls ?? [];
        const at = calls.findIndex((call) => call.tool === event.tool && call.status === "running");
        if (at === -1) return message;

        const call = calls[at];
        let updated: ToolCall = call;
        if (event.kind === "steps_planned") {
          updated = {
            ...call,
            steps: (event.steps ?? []).map((step) => ({ ...step, status: "waiting" })),
          };
        } else {
          const steps = call.steps ?? [];
          const index = steps.findIndex((step) => step.id === event.step_id);
          if (index === -1) return message;

          if (event.kind === "step_progress" && event.progress) {
            updated = {
              ...call,
              pages: {
                stepIndex: index,
                completed: event.progress.completed,
                total: event.progress.total,
              },
            };
          } else {
            const status =
              event.kind === "step_started"
                ? "running"
                : event.kind === "step_failed" || event.outcome === "failed"
                  ? "failed"
                  : "completed";
            updated = {
              ...call,
              steps: steps.map((step, i) => (i === index ? { ...step, status } : step)),
            };
          }
        }
        return {
          ...message,
          toolCalls: calls.map((item, i) => (i === at ? updated : item)),
        };
      });
    case "artifact":
      return updateStreaming(messages, (message) => ({
        ...message,
        // a document changed twice in one reply is one card, with the latest version
        artifacts: [
          ...(message.artifacts ?? []).filter((item) => item.id !== event.artifact.id),
          event.artifact,
        ],
      }));
    case "thinking":
      return updateStreaming(messages, (message) => ({
        ...message,
        thinking: (message.thinking ?? "") + event.text,
      }));
    case "question":
      return updateStreaming(messages, (message) => ({
        ...message,
        question: { question: event.question, options: event.options },
      }));
    case "memory": {
      const { type: _, ...change } = event;
      // a saved change must be seen even if the reply was stopped a moment before
      const target =
        messages.findLast((message) => message.status === "streaming") ??
        messages.findLast((message) => message.role === "assistant");
      return messages.map((message) =>
        message === target ? { ...message, memory: [...(message.memory ?? []), change] } : message,
      );
    }
    case "completed":
      return updateStreaming(messages, (message) =>
        keepLiveParts(message, normalizeMessage(event.assistantMessage)),
      );
    case "error":
      return updateStreaming(messages, (message) => ({ ...message, status: "failed" }));
    default:
      return messages;
  }
}

/** The reply with the page its running browser step works on: the first one of that action still running. */
export function withBrowserPage(
  messages: ChatMessage[],
  messageId: string,
  action: string,
  page: { title: string; url: string },
): ChatMessage[] {
  return messages.map((message) => {
    if (message.id !== messageId) return message;
    const calls = message.toolCalls ?? [];
    const at = calls.findIndex(
      (call) => call.tool === `browser_${action}` && call.status === "running" && !call.page,
    );
    if (at === -1) return message;
    return {
      ...message,
      toolCalls: calls.map((call, index) => (index === at ? { ...call, page } : call)),
    };
  });
}

/** Whatever is still streaming stops where it is. */
export function settle(messages: ChatMessage[], status: "stopped" | "failed"): ChatMessage[] {
  return messages.map((message) => (isWriting(message) ? { ...message, status } : message));
}

/** Fenced code blocks with a file-like name for the side panel. */
export function codeFileName(language: string | undefined, index: number): string {
  const extensions: Record<string, string> = {
    python: "py",
    py: "py",
    javascript: "js",
    js: "js",
    typescript: "ts",
    ts: "ts",
    tsx: "tsx",
    jsx: "jsx",
    json: "json",
    bash: "sh",
    sh: "sh",
    html: "html",
    css: "css",
    sql: "sql",
    java: "java",
    go: "go",
    rust: "rs",
    yaml: "yml",
    markdown: "md",
  };
  const ext = (language && extensions[language.toLowerCase()]) || "txt";
  return `snippet${index > 0 ? index + 1 : ""}.${ext}`;
}

/** `id` is the open chat; `artifact` is the document open in the side panel. */
export const validateChatSearch = ({
  id,
  artifact,
}: Record<string, unknown>): { id?: string; artifact?: string } => ({
  ...(typeof id === "string" || typeof id === "number" ? { id: String(id) } : {}),
  ...(typeof artifact === "string" && artifact ? { artifact } : {}),
});

/** "5 minutes ago", "a day ago", ... for a past time. */
export function relativeTime(
  iso: string,
  t: Translate,
  language: string,
  now = Date.now(),
): string {
  const date = dayjs(iso);
  if (Math.abs(date.diff(now)) < MINUTE_MS) return t("common:date.justNow");
  return date.locale(dateLocale(language)).from(now);
}
