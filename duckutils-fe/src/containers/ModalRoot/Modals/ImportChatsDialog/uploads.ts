/* Uploading what goes with the chats and making the documents, saying how each file does. */
import type { ArtifactSummary, CreateArtifactRequest } from "@/api/artifacts/models";
import { sayError } from "@/utilities/errorText";
import { MAX_DOCUMENT_BYTES, isAlreadyThere, titleOf, toMarkdown } from "./documents";
import type { FileResult, Upload, Uploaded } from "./models";
import { isAboutFile, refusalOf } from "./service";

interface UploadActions {
  upload: (file: File) => Promise<{ id: string }>;
  remove: (id: string) => Promise<unknown>;
  onResult: (result: FileResult) => void;
  isStopped: () => boolean;
}

export function createUploader(uploads: Upload[], actions: UploadActions) {
  const { upload, remove, onResult, isStopped } = actions;
  const uploaded: Uploaded = {};
  const refused = new Set<Upload>();

  const say = (item: Upload, status: FileResult["status"], reason?: FileResult["reason"]) => {
    const { chatId, chatTitle, name } = item;
    onResult({ key: `${chatId}/${name}`, name, chatTitle, status, reason });
  };

  /** A chat is over: without it, what was uploaded for it is removed. */
  const settle = (chatId: string, outcome: "imported" | "skipped" | "failed") => {
    for (const item of uploads.filter((one) => one.chatId === chatId)) {
      const id = uploaded[chatId]?.[item.name];
      if (!id) continue;
      if (outcome === "imported") {
        say(item, "attached");
        continue;
      }
      // refused when the server did attach it after all, which is as good
      void remove(id).catch(() => {});
      const reason = outcome === "skipped" ? "chatSkipped" : "chatFailed";
      say(item, "failed", `chat:import.files.${reason}`);
    }
    delete uploaded[chatId];
  };

  return {
    uploaded,
    settle,
    settleRest: () => Object.keys(uploaded).forEach((chatId) => settle(chatId, "failed")),
    attach: async (chatIds: string[]) => {
      for (const item of uploads.filter((one) => chatIds.includes(one.chatId))) {
        if (isStopped()) return;
        if (uploaded[item.chatId]?.[item.name] || refused.has(item)) continue;
        say(item, "uploading");
        try {
          const { id } = await upload(item.file);
          uploaded[item.chatId] = { ...uploaded[item.chatId], [item.name]: id };
          say(item, "uploaded");
        } catch (error) {
          const aboutFile = isAboutFile(error);
          say(item, "failed", aboutFile ? refusalOf(error) : sayError(error));
          if (!aboutFile) throw error;
          refused.add(item);
        }
      }
    },
  };
}

interface DocumentActions {
  find: (title: string) => Promise<ArtifactSummary[]>;
  create: (request: CreateArtifactRequest) => Promise<unknown>;
  onResult: (result: FileResult) => void;
  isStopped: () => boolean;
}

/** Returns why it stopped by itself, or an empty string. */
export async function createDocuments(files: File[], actions: DocumentActions) {
  const { find, create, onResult, isStopped } = actions;
  for (const file of files) {
    if (isStopped()) break;
    const say = (status: FileResult["status"], reason?: FileResult["reason"]) =>
      onResult({ key: `/${file.name}`, name: file.name, chatTitle: "", status, reason });
    say("creating");
    const content = await toMarkdown(file).catch(() => null);
    if (content === null) say("failed", "chat:import.files.unreadable");
    else if (!content.trim()) say("failed", "chat:import.files.noText");
    else if (new TextEncoder().encode(content).length > MAX_DOCUMENT_BYTES)
      say("failed", "chat:import.files.tooLong");
    else {
      const title = titleOf(file.name);
      try {
        if (isAlreadyThere(await find(title), title, content)) say("exists");
        else {
          await create({ type: "doc", title, contentText: content });
          say("created");
        }
      } catch (error) {
        const aboutFile = isAboutFile(error);
        say("failed", aboutFile ? refusalOf(error) : sayError(error));
        if (!aboutFile) return sayError(error);
      }
    }
  }
  return "";
}
