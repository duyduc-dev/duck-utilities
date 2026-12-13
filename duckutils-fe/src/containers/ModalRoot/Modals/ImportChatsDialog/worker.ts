/* Unzips and parses off the main thread: an export can be hundreds of megabytes. */
import { strFromU8, unzipSync } from "fflate";
import {
  readChats,
  referencedFiles,
  toConversation,
  type ParsedChat,
} from "@/utilities/claudeExport";
import type { ChatPreview, ReadReply, Unzipped, WorkerRequest } from "./models";

const chats = new Map<string, ParsedChat>();

/** Nothing bigger can be attached or become a document. */
const MAX_ENTRY_BYTES = 10 * 1024 * 1024;

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
};

/** The files of a ZIP the user made, by their names without folders. */
async function unzipFiles(zip: File): Promise<Unzipped> {
  const tooLarge: string[] = [];
  const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
  const entries = unzipSync(new Uint8Array(await zip.arrayBuffer()), {
    filter: ({ name, originalSize }) => {
      // folders, and what a Mac puts beside the files
      if (name.endsWith("/") || name.startsWith("__MACOSX") || baseName(name).startsWith("."))
        return false;
      if (originalSize > MAX_ENTRY_BYTES) tooLarge.push(baseName(name));
      return originalSize <= MAX_ENTRY_BYTES;
    },
  });
  const files = Object.entries(entries).map(([path, bytes]) => {
    const name = baseName(path);
    const type = TYPES[name.split(".").pop()!.toLowerCase()] ?? "";
    return new File([bytes as Uint8Array<ArrayBuffer>], name, { type });
  });
  return { files, tooLarge };
}

/** The JSON files of one picked file: itself, or those in the ZIP, the ones named after conversations first. */
async function jsonFiles(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) return [bytes];

  const names: string[] = [];
  unzipSync(bytes, {
    filter: (entry) => {
      if (/\.json$/i.test(entry.name) && !entry.name.startsWith("__MACOSX")) names.push(entry.name);
      return false;
    },
  });
  const named = names.filter((name) => /(^|\/)conversations[^/]*\.json$/i.test(name));
  const wanted = new Set(named.length ? named : names);
  return Object.values(unzipSync(bytes, { filter: (entry) => wanted.has(entry.name) }));
}

function parse(bytes: Uint8Array) {
  try {
    return readChats(JSON.parse(strFromU8(bytes)));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

async function read(files: File[]): Promise<ReadReply> {
  chats.clear();
  const ignored: string[] = [];
  const empty = new Set<string>();
  let recognised = false;
  for (const file of files) {
    let found = false;
    for (const bytes of await jsonFiles(file)) {
      const parsed = parse(bytes);
      if (!parsed) continue;
      found = recognised = true;
      for (const chat of parsed) {
        // the same chat in two files: the fuller one
        const known = chats.get(chat.externalId);
        if (!chat.messages.length) empty.add(chat.externalId);
        else if (!known || known.messages.length < chat.messages.length) {
          chats.set(chat.externalId, chat);
        }
      }
    }
    if (!found) ignored.push(file.name);
  }
  if (!recognised) return { failure: "chat:import.notExport" };
  // chats whose messages could none of them be read mean the format is not the expected one
  if (!chats.size) return { failure: empty.size ? "chat:import.notExport" : "chat:import.noChats" };

  const encoder = new TextEncoder();
  const previews: ChatPreview[] = [...chats.values()]
    .map((chat) => ({
      id: chat.externalId,
      title: chat.title,
      updatedAt: chat.updatedAt,
      messages: chat.messages.length,
      size: encoder.encode(JSON.stringify(toConversation(chat))).length,
      files: referencedFiles(chat),
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { chats: previews, ignored, empty: [...empty].filter((id) => !chats.has(id)).length };
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === "take") {
    self.postMessage(data.ids.map((id) => toConversation(chats.get(id)!, data.uploaded[id])));
    return;
  }
  if (data.type === "unzip") {
    self.postMessage(await unzipFiles(data.file).catch(() => null));
    return;
  }
  const reply = await read(data.files).catch(
    () => ({ failure: "chat:import.readFailed" }) as const,
  );
  self.postMessage(reply);
};
