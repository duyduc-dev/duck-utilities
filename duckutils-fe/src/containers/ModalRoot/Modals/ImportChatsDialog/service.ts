import type { ImportConversation, ImportResult } from "@/api/chat/models";
import type { TextKey } from "@/i18n/models";
import { ApiError } from "@/lib/http";
import { sayError } from "@/utilities/errorText";
import type { ChatPreview, ReadReply, Report, Unzipped, Uploaded, WorkerRequest } from "./models";

const BATCH_CHATS = 20;
const BATCH_BYTES = 4 * 1024 * 1024;

/** The reasons the server is known to give, as codes; anything else is shown as it is. */
const REASONS: Record<string, TextKey> = {
  empty: "chat:import.reason.empty",
  invalid_external_id: "chat:import.reason.invalid",
  invalid_conversation: "chat:import.reason.invalid",
  invalid_message: "chat:import.reason.invalid",
  invalid_role: "chat:import.reason.invalid",
  invalid_date: "chat:import.reason.invalid",
  too_many_messages: "chat:import.reason.tooManyMessages",
  message_too_long: "chat:import.reason.messageTooLong",
  save_failed: "chat:import.reason.saveFailed",
  invalid_attachment: "chat:import.reason.attachment",
};

/** The export is held by a worker; one question at a time. */
export function createExportReader() {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  let last: Promise<unknown> = Promise.resolve();

  const ask = <T>(request: WorkerRequest) => {
    const answer = () =>
      new Promise<T>((resolve, reject) => {
        worker.onmessage = ({ data }) => resolve(data as T);
        worker.onerror = () => reject(new Error("the export worker failed"));
        worker.postMessage(request);
      });
    const next = last.then(answer, answer);
    last = next;
    return next;
  };

  return {
    read: (files: File[]) =>
      ask<ReadReply>({ type: "read", files }).catch((): ReadReply => ({
        failure: "chat:import.readFailed",
      })),
    take: (ids: string[], uploaded: Uploaded) =>
      ask<ImportConversation[]>({ type: "take", ids, uploaded }),
    /** Null when the ZIP cannot be read. */
    unzip: (file: File) => ask<Unzipped | null>({ type: "unzip", file }).catch(() => null),
    close: () => worker.terminate(),
  };
}

export type ExportReader = ReturnType<typeof createExportReader>;

/** At most 20 chats a request, and about 4 MB; a bigger chat goes alone. */
export function planBatches(chats: ChatPreview[]) {
  const batches: ChatPreview[][] = [];
  let bytes = 0;
  for (const chat of chats) {
    const batch = batches.at(-1);
    if (batch && batch.length < BATCH_CHATS && bytes + chat.size <= BATCH_BYTES) {
      batch.push(chat);
      bytes += chat.size;
    } else {
      batches.push([chat]);
      bytes = chat.size;
    }
  }
  return batches;
}

function count(report: Report, batch: ChatPreview[], results: ImportResult[]) {
  const byId = new Map(results.map((result) => [result.externalId, result]));
  return batch.map(({ id, title }) => {
    const result = byId.get(id);
    if (result?.status === "imported") {
      report.imported += 1;
      return { id, outcome: "imported" as const };
    }
    // skipped for having nothing in it is not "already imported"
    if (result?.status === "skipped" && result.reason !== "empty") {
      report.skipped += 1;
      return { id, outcome: "skipped" as const };
    }
    const given = result?.reason ?? "";
    const reason = result
      ? (REASONS[given] ?? (given || "chat:import.noReason"))
      : "chat:import.noAnswer";
    report.failures.push({ id, title, reason });
    return { id, outcome: "failed" as const };
  });
}

/** A refusal that may be about one chat of the request, which halving it finds. */
const isAboutContent = (error: unknown) =>
  error instanceof ApiError && (error.httpStatus === 400 || error.httpStatus === 413);

/** A refused file says why itself; anything else is a failure that would repeat. */
export const isAboutFile = isAboutContent;
export const refusalOf = (error: unknown) => {
  const { httpStatus, message } = error as ApiError;
  return httpStatus === 413 ? sayError(error) : message;
};

interface Transport {
  send: (batch: ChatPreview[]) => Promise<ImportResult[]>;
  /** Uploads the files of these chats that are not uploaded yet. */
  attach: (batch: ChatPreview[]) => Promise<void>;
  /** A chat's import is over: its files are attached, or are to be removed. */
  settle: (chatId: string, outcome: "imported" | "skipped" | "failed") => void;
}

export async function runImport(
  chats: ChatPreview[],
  { send, attach, settle }: Transport,
  isStopped: () => boolean,
  onProgress: (done: number) => void,
): Promise<Report> {
  const report: Report = { imported: 0, skipped: 0, failures: [], notSent: 0, stoppedBy: "" };
  const queue = planBatches(chats);
  let done = 0;

  while (queue.length && !isStopped()) {
    const batch = queue.shift()!;
    try {
      await attach(batch);
      // stopped while the files were going up
      if (isStopped()) break;
      for (const { id, outcome } of count(report, batch, await send(batch))) settle(id, outcome);
    } catch (error) {
      if (!isAboutContent(error)) {
        report.stoppedBy = sayError(error);
        break;
      }
      if (batch.length > 1) {
        const half = Math.ceil(batch.length / 2);
        queue.unshift(batch.slice(0, half), batch.slice(half));
        continue;
      }
      const [{ id, title }] = batch;
      report.failures.push({ id, title, reason: refusalOf(error) });
      settle(id, "failed");
    }
    done += batch.length;
    onProgress(done);
  }
  report.notSent = chats.length - done;
  return report;
}
