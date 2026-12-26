// The socket to the DuckAI desktop app: the extension connects out, pairs or shows its token, then answers the
// app's requests. Nothing here needs `chrome`, so it is tested against a fake server.

import type { ExternalRequest, ExternalResult } from "../protocol.ts";
import { bareCode, PAIR_CODE_LENGTH } from "./messages.ts";
import type { LinkStatus } from "./messages.ts";

/** Loopback only, and fixed: nothing can point the extension somewhere else. */
export const DESKTOP_URL = "ws://127.0.0.1:47821";

/** The close code that follows "denied": the app does not accept the code or token (DESKTOP_CONTRACT.md, "browser"). */
const REFUSED = 1008;

interface Frame {
  id?: string;
  type?: string;
  payload?: unknown;
}

export interface LinkOptions {
  url: string;
  version: string;
  extensionId: string;
  token: { get(): Promise<string | undefined>; set(token: string): Promise<void>; clear(): Promise<void> };
  handle(request: ExternalRequest): Promise<ExternalResult>;
  onStatus(status: LinkStatus): void;
  /** The first and the longest wait before trying again. */
  minMs?: number;
  maxMs?: number;
  /** How long the app has to accept us. */
  readyMs?: number;
}

export class DesktopLink {
  private readonly options: LinkOptions;
  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private deadline?: ReturnType<typeof setTimeout>;
  private tries = 0;
  /** Raised by "pair" and "disconnect", so a connect that was reading the token gives up. */
  private turn = 0;

  constructor(options: LinkOptions) {
    this.options = options;
  }

  /** Connects with the stored token. Without one, or with a connection under way, nothing happens. */
  async start() {
    if (this.socket || this.retry) return;
    const turn = this.turn;
    const token = await this.options.token.get();
    if (turn !== this.turn || this.socket || this.retry) return;
    if (token) this.open({ token });
    else this.report({ state: "off", paired: false });
  }

  /** Forgets any old token and pairs with the code the app shows. */
  async pair(code: string) {
    const bare = bareCode(code);
    if (bare.length !== PAIR_CODE_LENGTH) throw new Error(`The code has ${PAIR_CODE_LENGTH} characters`);
    this.drop();
    const turn = this.turn;
    await this.options.token.clear();
    if (turn === this.turn) this.open({ code: bare });
  }

  /** Closes the connection and forgets the token. */
  async disconnect() {
    this.drop();
    await this.options.token.clear();
    this.report({ state: "off", paired: false });
  }

  private report(status: LinkStatus) {
    this.options.onStatus(status);
  }

  private drop() {
    this.turn++;
    clearTimeout(this.retry);
    clearTimeout(this.deadline);
    this.retry = undefined;
    this.tries = 0;
    const socket = this.socket;
    this.socket = undefined;
    socket?.close(1000);
  }

  private open(secret: { token?: string; code?: string }) {
    const pairing = secret.code !== undefined;
    const socket = new WebSocket(this.options.url);
    this.socket = socket;
    let ready = false;
    this.report({ state: "connecting", paired: !pairing });
    this.deadline = setTimeout(() => socket.close(), this.options.readyMs ?? 10_000);

    const current = () => this.socket === socket;
    const send = (type: string, payload: unknown, id: string = crypto.randomUUID()) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ id, type, payload }));
    };
    const accepted = () => {
      ready = true;
      this.tries = 0;
      clearTimeout(this.deadline);
      this.report({ state: "connected", paired: true });
    };
    // The app said no: forget the token and do not try again by itself.
    const refused = () => {
      this.drop();
      // a reset in the app can also end the connection that the code opened
      const error = pairing && !ready ? "DuckAI desktop did not accept the code" : "DuckAI desktop no longer accepts this browser. Pair again.";
      void this.options.token.clear().then(() => this.report({ state: "off", paired: false, error }));
    };

    socket.addEventListener("open", () => {
      if (!current()) return;
      send("hello", { version: this.options.version, extensionId: this.options.extensionId, token: secret.token });
      if (pairing) send("pair", { code: secret.code });
    });

    socket.addEventListener("message", (event) => {
      if (!current()) return;
      const frame = parse(event.data);
      if (!frame) return;
      if (frame.type === "ping") send("pong", {}, frame.id);
      else if (frame.type === "denied") refused();
      else if (frame.type === "paired" && pairing && !ready) {
        const token = (frame.payload as { token?: unknown } | undefined)?.token;
        if (typeof token !== "string" || !token) return;
        ready = true; // nothing else is read as a second answer while the token is written
        void this.options.token.set(token).then(() => current() && accepted());
      } else if (frame.type === "ready" && !pairing) accepted();
      // never before the app has accepted us
      else if (frame.type === "request" && ready) void this.answer(frame, send);
    });

    socket.addEventListener("close", (event) => {
      if (!current()) return;
      if (event.code === REFUSED) return refused();
      this.socket = undefined;
      clearTimeout(this.deadline);
      if (pairing && !ready) {
        return this.report({ state: "off", paired: false, error: "Could not pair. Is DuckAI desktop open and the code right?" });
      }
      this.later();
    });
  }

  // 1 s, 2 s, 4 s … up to 30 s, each cut by up to half at random.
  private later() {
    const { minMs = 1000, maxMs = 30_000 } = this.options;
    const wait = Math.min(maxMs, minMs * 2 ** this.tries++);
    this.report({ state: "retrying", paired: true });
    this.retry = setTimeout(() => {
      this.retry = undefined;
      void this.start();
    }, Math.max(minMs, wait * (0.5 + Math.random() / 2)));
  }

  private async answer(frame: Frame, send: (type: string, payload: unknown, id?: string) => void) {
    const given = (typeof frame.payload === "object" && frame.payload) || {};
    const request = { id: frame.id, ...given } as ExternalRequest;
    send("response", await this.options.handle(request), frame.id);
  }
}

function parse(data: unknown): Frame | undefined {
  if (typeof data !== "string") return undefined;
  try {
    const frame: unknown = JSON.parse(data);
    return typeof frame === "object" && frame ? (frame as Frame) : undefined;
  } catch {
    return undefined;
  }
}
