import { useEffect, useRef, useState } from "react";
import { deleteAttachment, uploadAttachment } from "@/api/chat";
import type { Attachment } from "@/api/chat/models";
import { ApiError } from "@/lib/http";
import { sayError } from "@/utilities/errorText";
import { MAX_ATTACHMENTS, attachmentProblem, isImageName } from "@/utilities/attachments";
import type { Message } from "@/utilities/message";

export interface AttachmentDraft {
  key: string;
  file: File;
  /** Local preview of an image, shown before and while it uploads. */
  previewUrl?: string;
  status: "uploading" | "done" | "error";
  /** 0 to 1. */
  progress: number;
  attachment?: Attachment;
  error?: Message;
}

let nextKey = 0;
const newDraftKey = () => `draft-${nextKey++}`;

/** Uploads one file, reporting how it goes. It is listed in `running` until it is over, so it can be aborted. */
async function runUpload(
  file: File,
  key: string,
  running: Map<string, AbortController>,
  report: (change: Partial<AttachmentDraft>) => void,
) {
  const controller = new AbortController();
  running.set(key, controller);
  try {
    const attachment = await uploadAttachment({
      file,
      signal: controller.signal,
      onProgress: (progress) => report({ progress }),
    });
    report({ status: "done", progress: 1, attachment });
  } catch (failure) {
    if (controller.signal.aborted) return;
    report({
      status: "error",
      // a 400 says which rule the file broke; anything else is not worded for the user
      error:
        failure instanceof ApiError && failure.httpStatus === 400
          ? failure.message
          : sayError(failure),
    });
  } finally {
    running.delete(key);
  }
}

/** Files chosen for the next message: each is uploaded at once and can be removed. */
export function useAttachmentDrafts() {
  const [drafts, setDrafts] = useState<AttachmentDraft[]>([]);
  // Mirrors `drafts` so callbacks and the unmount cleanup see the current list.
  const latest = useRef<AttachmentDraft[]>([]);
  const update = (change: (list: AttachmentDraft[]) => AttachmentDraft[]) => {
    latest.current = change(latest.current);
    setDrafts(latest.current);
  };
  const uploads = useRef(new Map<string, AbortController>());

  const patch = (key: string, change: Partial<AttachmentDraft>) =>
    update((list) => list.map((draft) => (draft.key === key ? { ...draft, ...change } : draft)));

  const upload = (key: string, file: File) =>
    runUpload(file, key, uploads.current, (change) => patch(key, change));

  /** Starts uploading what fits; returns a message about whatever was refused. */
  const add = (files: File[]): Message[] => {
    const problems: Message[] = [];
    let overLimit = false;
    const accepted: File[] = [];
    let room = MAX_ATTACHMENTS - latest.current.length;
    for (const file of files) {
      const problem = attachmentProblem(file);
      if (problem) problems.push(problem);
      else if (room > 0) {
        accepted.push(file);
        room -= 1;
      } else if (!overLimit) {
        overLimit = true;
        problems.push({ key: "errors:file.limit", values: { count: MAX_ATTACHMENTS } });
      }
    }
    const added = accepted.map<AttachmentDraft>((file) => ({
      key: newDraftKey(),
      file,
      previewUrl: isImageName(file.name) ? URL.createObjectURL(file) : undefined,
      status: "uploading",
      progress: 0,
    }));
    if (added.length > 0) {
      update((list) => [...list, ...added]);
      for (const draft of added) void upload(draft.key, draft.file);
    }
    return problems;
  };

  const release = (draft: AttachmentDraft) => {
    if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
  };

  const remove = (key: string) => {
    const draft = latest.current.find((item) => item.key === key);
    if (!draft) return;
    uploads.current.get(key)?.abort();
    release(draft);
    if (draft.attachment) void deleteAttachment(draft.attachment.id).catch(() => undefined);
    update((list) => list.filter((item) => item.key !== key));
  };

  /** Takes back the files of a refused message: uploaded already, and part of no message. */
  const restore = (returned: AttachmentDraft[]) =>
    update((list) => [
      ...returned.map((draft) => ({
        ...draft,
        previewUrl: isImageName(draft.file.name) ? URL.createObjectURL(draft.file) : undefined,
      })),
      ...list,
    ]);

  /** After sending: the files now belong to the message, so nothing is deleted. */
  const clear = () => {
    latest.current.forEach(release);
    update(() => []);
  };

  // Leaving with unsent files discards them.
  useEffect(() => {
    const running = uploads.current;
    return () => {
      running.forEach((controller) => controller.abort());
      for (const draft of latest.current) {
        release(draft);
        if (draft.attachment) void deleteAttachment(draft.attachment.id).catch(() => undefined);
      }
    };
  }, []);

  return {
    drafts,
    uploading: drafts.some((draft) => draft.status === "uploading"),
    attachments: drafts.flatMap((draft) => (draft.attachment ? [draft.attachment] : [])),
    add,
    remove,
    restore,
    clear,
  };
}
