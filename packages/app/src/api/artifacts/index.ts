import { apiDownload, apiFetch, apiPostForBlob } from "@/lib/http";
import type {
  Artifact,
  ArtifactAsset,
  ArtifactChat,
  ArtifactSummary,
  ArtifactVersion,
  CreateArtifactRequest,
  PageSettings,
  RestoreArtifactRequest,
  SaveArtifactRequest,
  UpdateArtifactRequest,
} from "./models";

const artifactPath = (id: string) => `/v1/artifacts/${encodeURIComponent(id)}`;

export const listArtifacts = (query: string) =>
  apiFetch<ArtifactSummary[]>("/v1/artifacts", { params: query ? { query } : undefined });

export const createArtifact = (data: CreateArtifactRequest) =>
  apiFetch<Artifact>("/v1/artifacts", { method: "POST", data });

export const getArtifact = (id: string) => apiFetch<Artifact>(artifactPath(id));

export const saveArtifact = ({ id, ...data }: SaveArtifactRequest & { id: string }) =>
  apiFetch<Artifact>(artifactPath(id), { method: "PUT", data });

export const updateArtifact = ({ id, ...data }: UpdateArtifactRequest & { id: string }) =>
  apiFetch<ArtifactSummary>(artifactPath(id), { method: "PATCH", data });

export const updatePageSettings = (id: string, settings: PageSettings) =>
  apiFetch<unknown>(`${artifactPath(id)}/page-settings`, { method: "PUT", data: settings });

export const deleteArtifact = (id: string) =>
  apiFetch<void>(artifactPath(id), { method: "DELETE" });

export const restoreArtifact = ({ id, ...data }: RestoreArtifactRequest & { id: string }) =>
  apiFetch<Artifact>(`${artifactPath(id)}/restore`, { method: "POST", data });

export const listArtifactChats = (id: string) =>
  apiFetch<ArtifactChat[]>(`${artifactPath(id)}/conversations`);

/** "In this chat": the documents linked to a conversation. */
export const listChatArtifacts = (chatId: string) =>
  apiFetch<ArtifactSummary[]>(`/v1/conversations/${encodeURIComponent(chatId)}/artifacts`);

export const listArtifactVersions = (id: string) =>
  apiFetch<ArtifactVersion[]>(`${artifactPath(id)}/versions`);

export const uploadArtifactAsset = ({ artifactId, file }: { artifactId: string; file: File }) => {
  const body = new FormData();
  body.set("file", file);
  return apiFetch<ArtifactAsset>(`${artifactPath(artifactId)}/assets`, {
    method: "POST",
    data: body,
  });
};

export const downloadArtifactAsset = (id: string) =>
  apiDownload(`/v1/artifact-assets/${encodeURIComponent(id)}`);

/** The PDF of a self-contained HTML page, printed by the server. */
export const printArtifactPdf = (html: string) => apiPostForBlob("/v1/artifacts/pdf", { html });
