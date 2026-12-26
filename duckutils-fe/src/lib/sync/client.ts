import { createHub } from "./hub";
import type { HubMessage, SyncClient, TabMessage } from "./models";

/** This tab's line to the hub: the shared worker, or a hub of its own where the browser has none. */
function open(): SyncClient {
  const listeners = new Set<(message: HubMessage) => void>();
  const hear = (message: HubMessage) => listeners.forEach((listener) => listener(message));
  let joined: TabMessage | null = null;
  let send: (message: TabMessage) => void;

  function startOwnHub() {
    const hub = createHub();
    send = hub.connect(hear);
    window.addEventListener("online", () => hub.wake());
    if (joined) send(joined);
  }

  try {
    const worker = new SharedWorker(new URL("./worker.ts", import.meta.url), {
      type: "module",
      name: "duckutils-sync",
    });
    worker.port.onmessage = ({ data }: MessageEvent<HubMessage>) => hear(data);
    // a browser with shared workers but no module ones
    worker.onerror = startOwnHub;
    send = (message) => worker.port.postMessage(message);
  } catch {
    startOwnHub();
  }

  function post(message: TabMessage) {
    if (message.type !== "relay") joined = message.type === "join" ? message : null;
    send(message);
  }

  // a closed tab must not keep its account's stream open; one brought back joins again
  window.addEventListener("pagehide", () => send({ type: "leave" }));
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && joined) send(joined);
  });

  return {
    post,
    listen(listener: (message: HubMessage) => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let client: SyncClient | null = null;

export const syncClient = () => (client ??= open());
