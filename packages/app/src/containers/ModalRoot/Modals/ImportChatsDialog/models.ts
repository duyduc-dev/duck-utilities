import type { ImportConversation } from "@/api/chat/models";
import type { TextKey } from "@/i18n/models";
import type { ReferencedFile } from "@/utilities/claudeExport";
import type { Message } from "@/utilities/message";

/** What the list shows of a chat; the chat itself stays in the worker until it is sent. */
export interface ChatPreview {
  id: string;
  title: string;
  updatedAt: string;
  messages: number;
  /** Bytes it takes in a request. */
  size: number;
  files: ReferencedFile[];
}

export interface ExportContents {
  chats: ChatPreview[];
  /** Files no chats were found in. */
  ignored: string[];
  /** Chats left out because they have no text. */
  empty: number;
}

export type ReadFailure = Extract<
  TextKey,
  "chat:import.notExport" | "chat:import.noChats" | "chat:import.readFailed"
>;

/** By chat id, the attachment id of each file name that was uploaded for it. */
export type Uploaded = Record<string, Record<string, string>>;

export type WorkerRequest =
  | { type: "read"; files: File[] }
  | { type: "take"; ids: string[]; uploaded: Uploaded }
  | { type: "unzip"; file: File };

export interface Unzipped {
  files: File[];
  /** Entries too big to be used. */
  tooLarge: string[];
}

export type ReadReply = ExportContents | { failure: ReadFailure };

interface ImportFailure {
  id: string;
  title: string;
  /** A `Message` for `messageText`. */
  reason: string;
}

export interface Report {
  imported: number;
  skipped: number;
  failures: ImportFailure[];
  /** Chats never sent: the import was stopped, by the user or by an error that would repeat. */
  notSent: number;
  /** Why it stopped by itself. */
  stoppedBy: string;
}

/** An added file that goes with a chat. */
export interface Upload {
  chatId: string;
  chatTitle: string;
  /** The name the chat gives it. */
  name: string;
  file: File;
  times: number;
}

export interface Unused {
  name: string;
  reason: Message;
}

/** What importing will do with the added files. */
export interface FilePlan {
  uploads: Upload[];
  documents: File[];
  unused: Unused[];
  missing: { chatId: string; chatTitle: string; names: string[] }[];
}

export interface FileResult {
  key: string;
  name: string;
  /** The chat it belongs to; empty for a document. */
  chatTitle: string;
  status: "uploading" | "uploaded" | "attached" | "creating" | "created" | "exists" | "failed";
  /** A `Message` for `messageText`, when it failed. */
  reason?: Message;
}

/** The export is held by a worker; one question at a time. */
export interface ExportReader {
  read: (files: File[]) => Promise<ReadReply>;
  take: (ids: string[], uploaded: Uploaded) => Promise<ImportConversation[]>;
  /** Null when the ZIP cannot be read. */
  unzip: (file: File) => Promise<Unzipped | null>;
  close: () => void;
}

/** How far the import is, in chats. */
export interface ImportCounts {
  done: number;
  total: number;
}
