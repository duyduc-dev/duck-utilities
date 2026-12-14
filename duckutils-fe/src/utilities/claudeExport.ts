/*
 * Reads the chats out of a claude.ai data export. The format is assumed, not verified against a real file, so
 * everything that depends on it is here and tolerant:
 * - the chats are an array, or wrapped as `conversations` / `chats` / `data`, or a single chat on its own;
 * - a chat has `uuid` (or `id`), `name`, `created_at`, `updated_at` and `chat_messages` (or `messages`);
 * - a message has `sender` (or `role`) "human" | "user" | "assistant", `content` blocks and `text`;
 * - `text` blocks are the message, `text` when there is none; thinking and tool blocks are left out, except
 *   the text an artifact was made with, kept as a fenced code block;
 * - an attachment's `extracted_content` is part of the message, fenced, after its name; pasted text is an
 *   attachment without a name. Files are only named. A message stays within what the server takes by
 *   cutting attachment text, never the rest.
 * - a file the user adds takes the place of its name in the first of their messages that has it.
 */
import dayjs from "@/lib/dayjs";
import type { ImportConversation } from "@/api/chat/models";

const ROLES: Record<string, "user" | "assistant"> = {
  human: "user",
  user: "user",
  assistant: "assistant",
};

interface ParsedMessage {
  role: "user" | "assistant";
  createdAt: string;
  /** The typed text and the artifacts. */
  body: string;
  /** Files the export only names. */
  files: string[];
  /** Attachments the export holds the text of; an empty name is pasted text. */
  attachments: { name: string; content: string }[];
}

export interface ParsedChat {
  externalId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ParsedMessage[];
}

/** A file a chat names: the message a copy of it goes to, and how many of its messages name it. */
export interface ReferencedFile {
  name: string;
  message: number;
  times: number;
}

/** Two spellings of one file name: ZIPs made on a Mac write accents apart. */
export const fileKey = (name: string) => name.normalize("NFC").toLowerCase();

type Raw = Record<string, unknown>;

/** The most a title can hold in the database. */
const TITLE_LENGTH = 255;
const FALLBACK_TITLE_LENGTH = 60;
/** The most the server takes in one message. */
const MESSAGE_LENGTH = 100_000;
const TRUNCATED = "[… truncated]";

/** What the export writes where it could not put a block into `text`. */
const UNSUPPORTED = /```\s*This block is not supported on your current device yet\.\s*```/g;

const isObject = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isObject) : []);
// the database refuses NUL
const text = (value: unknown) => (typeof value === "string" ? value.replaceAll("\0", "") : "");

function date(...values: unknown[]) {
  for (const value of values) {
    const time = dayjs(text(value));
    if (time.isValid()) return time.toISOString();
  }
  return "";
}

/** A fence longer than any inside, so the code cannot close it. */
function fenced(code: string, language: string, inside = code) {
  let longest = 2;
  // not spread into Math.max: a long text can hold more runs than a call takes arguments
  for (const [run] of inside.matchAll(/`+/g)) longest = Math.max(longest, run.length);
  const fence = "`".repeat(longest + 1);
  return `${fence}${language}\n${code}\n${fence}`;
}

/** Its start, without half of a two-unit character at the end. */
const cut = (value: string, length: number) =>
  value.slice(0, length).replace(/[\uD800-\uDBFF]$/, "");

/** The attachments with their text, in at most `room` characters: the short ones whole, the long ones cut. */
function attachmentParts(attachments: ParsedMessage["attachments"], room: number) {
  // what is not attachment text: the names, the fences, the markers and the blank lines between
  const items = attachments.map(({ name, content }) => ({
    head: name || !content ? `📎 ${name || "attachment"}` : "",
    content,
  }));
  const fixed = items.reduce((sum, { head, content }) => {
    const frame = content ? fenced(`\n${TRUNCATED}`, "", content).length : 0;
    return sum + head.length + frame + 3;
  }, 0);
  let left = room - fixed;
  if (left < 0) return room >= TRUNCATED.length + 2 ? [TRUNCATED] : [];

  const given = new Map<number, number>();
  const shortestFirst = [...items.keys()].sort(
    (a, b) => items[a].content.length - items[b].content.length,
  );
  shortestFirst.forEach((index, place) => {
    const share = Math.floor(left / (items.length - place));
    const length = Math.min(items[index].content.length, share);
    given.set(index, length);
    left -= length;
  });

  return items.map(({ head, content }, index) => {
    if (!content) return head;
    const length = given.get(index)!;
    const kept = length < content.length ? `${cut(content, length)}\n${TRUNCATED}` : content;
    return [head, fenced(kept, "")].filter(Boolean).join("\n");
  });
}

/** What a message says, without the names of the files that are sent with it. */
function compose({ body, files, attachments }: ParsedMessage, sent?: ReadonlySet<string>) {
  const names = files.filter((name) => !sent?.has(name)).map((name) => `📎 ${name}`);
  const start = [body, names.join("\n")].filter(Boolean).join("\n\n");
  return [start, ...attachmentParts(attachments, MESSAGE_LENGTH - start.length)]
    .filter(Boolean)
    .join("\n\n");
}

function languageOf({ language, type }: Raw) {
  const named = text(language).toLowerCase();
  // an imported document is shown as code, never run as a widget
  if (/^[a-z0-9+#]+$/.test(named)) return named;
  if (text(type).includes("html")) return "html";
  return text(type).includes("markdown") ? "markdown" : "";
}

function artifactText(block: Raw) {
  const input = isObject(block.input) ? block.input : {};
  const name = text(block.name);
  const code = name.includes("artifact")
    ? text(input.content)
    : name === "create_file"
      ? text(input.file_text)
      : "";
  if (!code) return "";
  const title = text(input.title) || text(input.path);
  return (title ? `**${title}**\n\n` : "") + fenced(code, languageOf(input));
}

function partsOf(message: Raw) {
  const blocks = list(message.content);
  const parts: string[] = [];
  let hasText = false;
  for (const block of blocks) {
    if (block.type === "text" && text(block.text)) {
      hasText = true;
      parts.push(text(block.text));
    } else if (block.type === "tool_use") {
      parts.push(artifactText(block));
    }
  }
  if (!hasText) {
    const plain = text(message.text) || text(message.content);
    parts.unshift(plain.replace(UNSUPPORTED, "").trim());
  }
  const given = list(message.attachments).map((file) => ({
    name: text(file.file_name),
    content: text(file.extracted_content),
  }));
  const attachments = given.filter(({ name, content }) => content || !name);
  const withText = new Set(attachments.map(({ name }) => name));
  const named = [
    ...given.filter(({ name, content }) => name && !content).map(({ name }) => name),
    ...list(message.files).map((file) => text(file.file_name) || "attachment"),
  ];
  const files = [...new Set(named)].filter((name) => !withText.has(name));
  return { body: parts.filter(Boolean).join("\n\n"), files, attachments };
}

const messagesOf = (chat: Raw) => chat.chat_messages ?? chat.messages;

function isChat(value: unknown): value is Raw {
  if (!isObject(value) || !text(value.uuid ?? value.id)) return false;
  const messages = messagesOf(value);
  if (!Array.isArray(messages)) return false;
  return !messages.length || list(messages).some((message) => message.sender ?? message.role);
}

function parseChat(chat: Raw, now: string): ParsedChat {
  const raw = list(messagesOf(chat));
  const started = date(chat.created_at, raw[0]?.created_at, chat.updated_at) || now;
  const messages = raw.flatMap((message): ParsedMessage[] => {
    const role = ROLES[text(message.sender ?? message.role)];
    if (!role) return [];
    const parsed = { role, createdAt: date(message.created_at) || started, ...partsOf(message) };
    return compose(parsed).trim() ? [parsed] : [];
  });
  const firstLine = messages[0] ? compose(messages[0]).trim().split("\n")[0] : "";
  const title = text(chat.name ?? chat.title).trim() || firstLine.slice(0, FALLBACK_TITLE_LENGTH);
  return {
    externalId: text(chat.uuid ?? chat.id),
    title: [...title].slice(0, TITLE_LENGTH).join(""),
    createdAt: started,
    updatedAt: date(chat.updated_at, messages.at(-1)?.createdAt) || started,
    messages,
  };
}

/** The named files of the user's messages. */
export function referencedFiles({ messages }: ParsedChat) {
  const found = new Map<string, ReferencedFile>();
  messages.forEach(({ role, files, attachments }, message) => {
    if (role !== "user") return;
    const names = [...files, ...attachments.map(({ name }) => name)].filter(
      (name) => name && name !== "attachment",
    );
    for (const name of new Set(names)) {
      const known = found.get(name);
      if (known) known.times += 1;
      else found.set(name, { name, message, times: 1 });
    }
  });
  return [...found.values()];
}

/** The chat as it is sent; `uploaded` holds the attachment id of each file name that has one. */
export function toConversation(
  chat: ParsedChat,
  uploaded: Record<string, string> = {},
): ImportConversation {
  const references = referencedFiles(chat).filter(({ name }) => uploaded[name]);
  const messages = chat.messages.map((message, index) => {
    const here = references.filter((file) => file.message === index);
    const { role, createdAt } = message;
    if (!here.length) return { role, content: compose(message), createdAt };
    // empty when the message was only its files, which the server takes
    const content = compose(message, new Set(here.map(({ name }) => name)));
    return { role, content, createdAt, attachmentIds: here.map(({ name }) => uploaded[name]) };
  });
  return { ...chat, messages };
}

/** The chats of one parsed JSON file, those without any text included; null when it holds no chats at all. */
export function readChats(json: unknown, now = dayjs().toISOString()) {
  const wrapped = isObject(json) ? (json.conversations ?? json.chats ?? json.data ?? [json]) : json;
  if (!Array.isArray(wrapped)) return null;
  const chats = wrapped.filter(isChat);
  if (wrapped.length && !chats.length) return null;
  return chats.map((chat) => parseChat(chat, now));
}
