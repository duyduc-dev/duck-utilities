import { useEffect, useRef, useState } from "react";

/**
 * An object URL for a file that needs the session token to load, revoked after use. `key` says which file it is:
 * a new key loads again with the `load` of that moment.
 */
export function useBlobUrl(
  key: string,
  load: () => Promise<Blob>,
): { url: string | undefined; failed: boolean } {
  const [loaded, setLoaded] = useState<{ key: string; url?: string; failed?: boolean }>();
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    let url: string | undefined;
    let cancelled = false;
    loadRef
      .current()
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setLoaded({ key, url });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, failed: true });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);

  const current = loaded?.key === key ? loaded : undefined;
  return { url: current?.url, failed: !!current?.failed };
}
