import { createHub } from "./hub";
import type { TabMessage } from "./models";

const hub = createHub();
const scope = self as unknown as { onconnect: (event: MessageEvent) => void };

scope.onconnect = (event) => {
  const port = event.ports[0];
  const receive = hub.connect((message) => port.postMessage(message));
  port.onmessage = ({ data }: MessageEvent<TabMessage>) => receive(data);
};

self.addEventListener("online", () => hub.wake());
