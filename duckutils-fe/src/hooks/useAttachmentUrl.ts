import { useEffect, useState } from "react";
import { downloadAttachment } from "@/api/chat";

/** An object URL for a stored attachment, loaded with the session token and revoked after use. */
export function useAttachmentUrl(id: string): { url: string | undefined; failed: boolean } {
  const [loaded, setLoaded] = useState<{ id: string; url?: string; failed?: boolean }>();

  useEffect(() => {
    let url: string | undefined;
    let cancelled = false;
    downloadAttachment(id)
      .then(({ blob }) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setLoaded({ id, url });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ id, failed: true });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  const current = loaded?.id === id ? loaded : undefined;
  return { url: current?.url, failed: !!current?.failed };
}
