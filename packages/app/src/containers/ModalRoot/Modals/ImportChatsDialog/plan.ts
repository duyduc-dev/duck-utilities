import { fileKey } from "@/utilities/claudeExport";
import { MAX_ATTACHMENT_BYTES, attachmentProblem } from "@/utilities/attachments";
import { isDocumentName } from "./documents";
import type { ChatPreview, FilePlan } from "./models";

/** The most files the server attaches to one message. */
const PER_MESSAGE = 5;

/** The files added so far; one added again replaces the earlier one of that name. */
export function addFiles(known: File[], added: File[]) {
  const byName = new Map(known.map((file) => [fileKey(file.name), file]));
  for (const file of added) byName.set(fileKey(file.name), file);
  return [...byName.values()];
}

/** What the added files are for, given the chats chosen. */
export function planFiles(chats: ChatPreview[], selected: ReadonlySet<string>, added: File[]) {
  const plan: FilePlan = { uploads: [], documents: [], unused: [], missing: [] };
  const byName = new Map(added.map((file) => [fileKey(file.name), file]));
  const wanted = new Set<string>();

  for (const chat of chats.filter(({ id }) => selected.has(id))) {
    const inMessage = new Map<number, number>();
    const missing: string[] = [];
    for (const { name, message, times } of chat.files) {
      const file = byName.get(fileKey(name));
      wanted.add(fileKey(name));
      if (!file) {
        missing.push(name);
        continue;
      }
      const problem = attachmentProblem(file);
      const count = inMessage.get(message) ?? 0;
      if (problem) plan.unused.push({ name: file.name, reason: problem });
      else if (count >= PER_MESSAGE) {
        const reason = {
          key: "chat:import.files.overLimit",
          values: { chat: chat.title },
        } as const;
        plan.unused.push({ name: file.name, reason });
      } else {
        inMessage.set(message, count + 1);
        plan.uploads.push({ chatId: chat.id, chatTitle: chat.title, name, file, times });
      }
    }
    if (missing.length)
      plan.missing.push({ chatId: chat.id, chatTitle: chat.title, names: missing });
  }

  const elsewhere = new Set(chats.flatMap((chat) => chat.files.map(({ name }) => fileKey(name))));
  for (const [key, file] of byName) {
    if (wanted.has(key)) continue;
    const { name, size } = file;
    if (elsewhere.has(key)) plan.unused.push({ name, reason: "chat:import.files.notSelected" });
    else if (!isDocumentName(name)) plan.unused.push({ name, reason: "chat:import.files.noMatch" });
    else if (size === 0 || size > MAX_ATTACHMENT_BYTES) {
      const reason = size ? "errors:file.over10" : "errors:file.namedEmpty";
      plan.unused.push({ name, reason: { key: reason, values: { name } } });
    } else plan.documents.push(file);
  }
  // one name over the same file in several places is said once
  plan.unused = [...new Map(plan.unused.map((one) => [JSON.stringify(one), one])).values()];
  return plan;
}
