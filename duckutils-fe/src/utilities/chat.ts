import type { Attachment, ChatEvent, ChatMessage, ChatSummary, ToolCall } from "@/api/chat/models";

export const GROUP_ORDER = ["Today", "Yesterday", "Previous 7 days", "Older"] as const;
export type ChatGroup = (typeof GROUP_ORDER)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

export function groupOf(iso: string, now = new Date()): ChatGroup {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = new Date(iso).getTime();
  if (time >= startOfToday) return "Today";
  if (time >= startOfToday - DAY_MS) return "Yesterday";
  if (time >= startOfToday - 7 * DAY_MS) return "Previous 7 days";
  return "Older";
}

export interface ChatSection {
  label: ChatGroup;
  chats: ChatSummary[];
}

/** The server's newest-first list, split into dated sections (empty ones left out). */
export function groupChats(chats: ChatSummary[], now = new Date()): ChatSection[] {
  return GROUP_ORDER.map((label) => ({
    label,
    chats: chats.filter((chat) => groupOf(chat.updatedAt, now) === label),
  })).filter((section) => section.chats.length > 0);
}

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

export const PENDING_USER_ID = "pending-user";
export const PENDING_ASSISTANT_ID = "pending-assistant";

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
    createdAt: new Date().toISOString(),
  };
}

/** Messages before the one with this id (all of them if it is not found). */
export function messagesBefore(messages: ChatMessage[], id: string): ChatMessage[] {
  const at = messages.findIndex((message) => message.id === id);
  return at === -1 ? messages : messages.slice(0, at);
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
      return messages.map((message) =>
        message.status === "streaming"
          ? { ...message, content: message.content + event.text }
          : message,
      );
    case "tool_call":
      return messages.map((message) =>
        message.status === "streaming"
          ? {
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
            }
          : message,
      );
    case "tool_result":
      return messages.map((message) => {
        if (message.status !== "streaming") return message;
        // Tools run one after another: the result belongs to the first one still running.
        const calls = message.toolCalls ?? [];
        const at = calls.findIndex((call) => call.tool === event.tool && call.status === "running");
        if (at === -1) return message;
        return {
          ...message,
          toolCalls: calls.map((call, index) =>
            index === at ? { ...call, status: event.ok ? "done" : "failed" } : call,
          ),
        };
      });
    case "tool_step":
      return messages.map((message) => {
        if (message.status !== "streaming") return message;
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
      return messages.map((message) =>
        message.status === "streaming"
          ? {
              ...message,
              // a document changed twice in one reply is one card, with the latest version
              artifacts: [
                ...(message.artifacts ?? []).filter((item) => item.id !== event.artifact.id),
                event.artifact,
              ],
            }
          : message,
      );
    case "thinking":
      return messages.map((message) =>
        message.status === "streaming"
          ? { ...message, thinking: (message.thinking ?? "") + event.text }
          : message,
      );
    case "question":
      return messages.map((message) =>
        message.status === "streaming"
          ? { ...message, question: { question: event.question, options: event.options } }
          : message,
      );
    case "completed":
      return messages.map((message) =>
        message.status === "streaming" ? normalizeMessage(event.assistantMessage) : message,
      );
    case "error":
      return messages.map((message) =>
        message.status === "streaming" ? { ...message, status: "failed" } : message,
      );
    default:
      return messages;
  }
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

/** `?id=` of the open chat. */
/** `id` is the open chat; `artifact` is the document open in the side panel. */
export const validateChatSearch = ({
  id,
  artifact,
}: Record<string, unknown>): { id?: string; artifact?: string } => ({
  ...(typeof id === "string" || typeof id === "number" ? { id: String(id) } : {}),
  ...(typeof artifact === "string" && artifact ? { artifact } : {}),
});

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", DAY_MS],
  ["hour", 60 * 60 * 1000],
  ["minute", 60 * 1000],
];
const relativeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "5 minutes ago", "yesterday", ... for a past time. */
export function relativeTime(iso: string, now = Date.now()): string {
  const elapsed = new Date(iso).getTime() - now;
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(elapsed) >= size) return relativeFormat.format(Math.round(elapsed / size), unit);
  }
  return "just now";
}
