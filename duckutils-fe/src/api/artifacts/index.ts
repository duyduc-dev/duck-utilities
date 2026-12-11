import { apiFetch } from "@/lib/http";
import type { Artifact, SaveArtifactRequest } from "./models";

const artifactPath = (id: string) => `/v1/artifacts/${encodeURIComponent(id)}`;

export const getArtifact = (id: string) => apiFetch<Artifact>(artifactPath(id));

export const saveArtifact = ({ id, ...data }: SaveArtifactRequest & { id: string }) =>
  apiFetch<Artifact>(artifactPath(id), { method: "PUT", data });
