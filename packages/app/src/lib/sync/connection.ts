import { parseSseBlock } from "@/lib/http/service";
import { expiryOf } from "./token";
import type { ChatNotice } from "./models";

const MAX_RETRY_MS = 30_000;
/** The server writes a keepalive every 25 s: longer silence is a dead connection. */
const SILENCE_MS = 60_000;
/** A stream that lasted this long was a good one: the next wait starts small again. */
const STABLE_MS = 10_000;

interface Listeners {
  onNotice: (notice: ChatNotice) => void;
  onReconnected: () => void;
  onExpired: (token: string) => void;
}

function noticeOf(block: string): ChatNotice | null {
  const parsed = parseSseBlock(block);
  if (parsed?.event !== "conversation") return null;
  const data = parsed.data as Partial<ChatNotice> | null;
  if (data?.type !== "changed" && data?.type !== "deleted") return null;
  return { type: data.type, conversationId: data.conversationId ?? null };
}

async function read(response: Response, onBytes: () => void, listeners: Listeners) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    onBytes();
    buffer += value.replace(/\r\n/g, "\n");
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const notice = noticeOf(block);
      if (notice) listeners.onNotice(notice);
    }
  }
}

/** The event stream of one account, kept open: reconnected with backoff until it is closed. */
export function openConnection(apiUrl: string, firstToken: string, listeners: Listeners) {
  let token = firstToken;
  let refused = "";
  let closed = false;
  let wake = () => {};
  let abort = () => {};

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });

  async function run() {
    let retryIn = 1000;
    let opened = false;
    while (!closed) {
      const controller = new AbortController();
      abort = () => controller.abort();
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const alive = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(abort, SILENCE_MS);
      };
      const sent = token;
      let openedAt = 0;
      try {
        alive();
        const response = await fetch(`${apiUrl}/v1/events`, {
          headers: { Accept: "text/event-stream", Authorization: `Bearer ${sent}` },
          signal: controller.signal,
        });
        if (response.status === 401) {
          refused = sent;
          if (token === sent) listeners.onExpired(sent);
        } else if (response.ok && response.body) {
          openedAt = Date.now();
          if (opened) listeners.onReconnected();
          opened = true;
          await read(response, alive, listeners);
        }
      } catch {
        // no network, a broken or a silent stream: tried again below
      }
      clearTimeout(watchdog);
      if (closed) return;
      if (openedAt && Date.now() - openedAt >= STABLE_MS) retryIn = 1000;
      // a newer token needs no wait
      if (token !== sent && token !== refused) continue;
      await sleep(retryIn * (0.8 + Math.random() * 0.4));
      retryIn = Math.min(retryIn * 2, MAX_RETRY_MS);
    }
  }

  void run();

  return {
    /** A token of the same account: the one that lasts longest is kept. */
    use(next: string) {
      if (next === token || next === refused || expiryOf(next) < expiryOf(token)) return;
      const waitingForIt = token === refused;
      token = next;
      if (waitingForIt) wake();
    },
    wake: () => wake(),
    close() {
      closed = true;
      abort();
      wake();
    },
  };
}
