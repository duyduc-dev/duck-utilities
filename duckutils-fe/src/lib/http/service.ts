/** File name from a Content-Disposition header, preferring the UTF-8 `filename*` form. */
export function parseFileName(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim());
    } catch {
      // fall through to the plain form
    }
  }
  return (
    /filename\s*=\s*"([^"]*)"|filename\s*=\s*([^;]+)/i
      .exec(header)
      ?.slice(1)
      .find(Boolean)
      ?.trim() ?? null
  );
}
