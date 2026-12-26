import type { Attachment } from "@/api/chat/models";
import type { Message } from "@/utilities/message";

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
export function attachmentProblem(file: File): Message {
  const allowed = [...IMAGE_EXTENSIONS, ...FILE_EXTENSIONS].includes(extensionOf(file.name));
  if (!allowed) return { key: "errors:file.unsupported", values: { name: file.name } };
  if (file.size === 0) return { key: "errors:file.namedEmpty", values: { name: file.name } };
  if (file.size > MAX_ATTACHMENT_BYTES)
    return { key: "errors:file.over10", values: { name: file.name } };
  return "";
}

export function formatSize(bytes: number, language: string): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const isGigabytes = bytes >= 1024 * 1024 * 1024;
  const amount = (bytes / (isGigabytes ? 1024 * 1024 * 1024 : 1024 * 1024)).toLocaleString(
    language,
    {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    },
  );
  return `${amount} ${isGigabytes ? "GB" : "MB"}`;
}

export const attachmentUrl = (id: string) =>
  `/v1/conversation-attachments/${encodeURIComponent(id)}`;

const isImage = (attachment: Attachment) => attachment.kind === "image";

/** An SVG source file. It is a download, never shown as a picture: the server may call it an image. */
const isSvg = (attachment: Attachment) =>
  attachment.contentType.toLowerCase().startsWith("image/svg") ||
  extensionOf(attachment.fileName) === "svg";

/** An attachment shown as a picture: an image that is not an SVG. */
export const isPicture = (attachment: Attachment) => isImage(attachment) && !isSvg(attachment);
