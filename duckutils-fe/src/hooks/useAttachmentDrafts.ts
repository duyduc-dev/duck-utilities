import { useEffect, useRef, useState } from "react";
import { deleteAttachment, uploadAttachment } from "@/api/chat";
import type { Attachment } from "@/api/chat/models";
import { MAX_ATTACHMENTS, attachmentProblem, isImageName } from "@/utilities/attachments";

export interface AttachmentDraft {
  key: string;
  file: File;
  /** Local preview of an image, shown before and while it uploads. */
  previewUrl?: string;
  status: "uploading" | "done" | "error";
  /** 0 to 1. */
  progress: number;
  attachment?: Attachment;
  error?: string;
}

let nextKey = 0;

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

  const upload = async (key: string, file: File) => {
    const controller = new AbortController();
    uploads.current.set(key, controller);
    try {
      const attachment = await uploadAttachment({
        file,
        signal: controller.signal,
        onProgress: (progress) => patch(key, { progress }),
      });
      patch(key, { status: "done", progress: 1, attachment });
    } catch (failure) {
      if (controller.signal.aborted) return;
      patch(key, {
        status: "error",
        error: failure instanceof Error ? failure.message : "Upload failed.",
      });
    } finally {
      uploads.current.delete(key);
    }
  };

  /** Starts uploading what fits; returns a message about whatever was refused. */
  const add = (files: File[]): string => {
    const problems: string[] = [];
    const accepted: File[] = [];
    let room = MAX_ATTACHMENTS - latest.current.length;
    for (const file of files) {
      const problem = attachmentProblem(file);
      if (problem) problems.push(problem);
      else if (room > 0) {
        accepted.push(file);
        room -= 1;
      } else if (!problems.some((text) => text.startsWith("You can attach"))) {
        problems.push(`You can attach up to ${MAX_ATTACHMENTS} files to a message.`);
      }
    }
    const added = accepted.map<AttachmentDraft>((file) => ({
      key: `draft-${nextKey++}`,
      file,
      previewUrl: isImageName(file.name) ? URL.createObjectURL(file) : undefined,
      status: "uploading",
      progress: 0,
    }));
    if (added.length > 0) {
      update((list) => [...list, ...added]);
      for (const draft of added) void upload(draft.key, draft.file);
    }
    return problems.join(" ");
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
    clear,
  };
}
