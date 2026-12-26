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

export interface SseEvent {
  event: string;
  data: unknown;
}

/** One Server-Sent Events block; null when it carries no data (a comment). */
export function parseSseBlock(block: string): SseEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  if (!data.length) return null;
  const text = data.join("\n");
  try {
    return { event, data: JSON.parse(text) };
  } catch {
    return { event, data: text };
  }
}
