import type { Attachment } from "@/api/chat/models";

export const MAX_ATTACHMENTS = 10;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif"];
const FILE_EXTENSIONS = ["pdf", "txt", "md", "csv"];

/** Value for the picker's `accept` attribute. */
export const ATTACHMENT_ACCEPT = [...IMAGE_EXTENSIONS, ...FILE_EXTENSIONS]
  .map((extension) => `.${extension}`)
  .join(",");

const extensionOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

export const isImageName = (name: string) => IMAGE_EXTENSIONS.includes(extensionOf(name));

/** Why a chosen file cannot be attached, or an empty string if it can. */
export function attachmentProblem(file: File): string {
  const allowed = [...IMAGE_EXTENSIONS, ...FILE_EXTENSIONS].includes(extensionOf(file.name));
  if (!allowed) return `${file.name}: this type is not supported (use an image, PDF, TXT, MD or CSV).`;
  if (file.size === 0) return `${file.name}: this file is empty.`;
  if (file.size > MAX_ATTACHMENT_BYTES) return `${file.name}: larger than 10 MB.`;
  return "";
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const attachmentUrl = (id: string) =>
  `/v1/conversation-attachments/${encodeURIComponent(id)}`;

export const isImage = (attachment: Attachment) => attachment.kind === "image";
