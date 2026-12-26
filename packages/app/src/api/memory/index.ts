import { apiDownload, apiFetch } from "@/lib/http";
import type {
  DeletedDocument,
  DocumentInput,
  DocumentVersion,
  EditMode,
  EditResult,
  MemoryChange,
  MemoryDocument,
  MemoryDocumentSummary,
  MemorySettings,
} from "./models";

const documentPath = (id: string) => `/v1/memory/documents/${encodeURIComponent(id)}`;

export const getMemorySettings = () => apiFetch<MemorySettings>("/v1/memory/settings");

export const saveMemorySettings = (settings: MemorySettings) =>
  apiFetch<MemorySettings>("/v1/memory/settings", { method: "PUT", data: settings });

export const listDocuments = () => apiFetch<MemoryDocumentSummary[]>("/v1/memory/documents");

export const getDocument = (id: string) => apiFetch<MemoryDocument>(documentPath(id));

export const createDocument = (input: DocumentInput) =>
  apiFetch<MemoryDocument>("/v1/memory/documents", { method: "POST", data: input });

export const updateDocument = ({ id, input }: { id: string; input: DocumentInput }) =>
  apiFetch<MemoryDocument>(documentPath(id), { method: "PATCH", data: input });

export const deleteDocument = (id: string) =>
  apiFetch<void>(documentPath(id), { method: "DELETE" });

/** The assistant makes the changes to the documents that the instruction asks for. */
export const editMemory = (body: { instruction: string; mode: EditMode }) =>
  apiFetch<EditResult>("/v1/memory/edit", { method: "POST", data: body });

/** A zip of Markdown files. */
export const exportMemory = () => apiDownload("/v1/memory/export");

/** Newest first. */
export const listVersions = (id: string) =>
  apiFetch<DocumentVersion[]>(`${documentPath(id)}/versions`);

/** Brings a deleted document back too. */
export const restoreVersion = (versionId: string) =>
  apiFetch<MemoryDocument>(`/v1/memory/versions/${encodeURIComponent(versionId)}/restore`, {
    method: "POST",
  });

export const listDeleted = () => apiFetch<DeletedDocument[]>("/v1/memory/deleted");

/** The list names the document only: what comes back is its newest version. */
export async function restoreDeleted(id: string) {
  const [newest] = await listVersions(id);
  if (!newest) throw new Error("nothing to restore");
  return restoreVersion(newest.versionId);
}

export const purgeDeleted = (id: string) =>
  apiFetch<void>(`/v1/memory/deleted/${encodeURIComponent(id)}`, { method: "DELETE" });

const suggestionPath = (id: string) => `/v1/memory/suggestions/${encodeURIComponent(id)}`;

/** Every change still waiting for the user, in the shape of the stream's event. */
export const listSuggestions = () => apiFetch<MemoryChange[]>("/v1/memory/suggestions");

export const acceptSuggestion = (id: string) =>
  apiFetch<void>(`${suggestionPath(id)}/accept`, { method: "POST" });

export const dismissSuggestion = (id: string) =>
  apiFetch<void>(suggestionPath(id), { method: "DELETE" });
