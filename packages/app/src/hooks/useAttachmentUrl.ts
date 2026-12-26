import { downloadAttachment } from "@/api/chat";
import { useBlobUrl } from "./useBlobUrl";

/** An object URL for a stored attachment, loaded with the session token and revoked after use. */
export function useAttachmentUrl(id: string): { url: string | undefined; failed: boolean } {
  return useBlobUrl(id, async () => (await downloadAttachment(id)).blob);
}
