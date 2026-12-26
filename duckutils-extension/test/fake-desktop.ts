// A stand-in for the DuckAI desktop app's socket server: just enough of RFC 6455 for short text frames from the
// app and frames of any size from the extension.

import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

export interface Frame {
  id?: string;
  type: string;
  payload?: any;
}

export interface Client {
  origin?: string;
  send(type: string, payload?: unknown, id?: string): void;
  /** The next frame of this type the extension sent. */
  next(type: string): Promise<Frame>;
  close(code?: number): void;
  closed: Promise<void>;
}

function accept(request: IncomingMessage, socket: Duplex): Client {
  const key = createHash("sha1").update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);

  const frames: Frame[] = [];
  const waiting: { type: string; done(frame: Frame): void }[] = [];
  const write = (opcode: number, body: Buffer) => {
    const head = body.length < 126 ? [0x80 | opcode, body.length] : [0x80 | opcode, 126, body.length >> 8, body.length & 255];
    if (!socket.writableEnded) socket.write(Buffer.concat([Buffer.from(head), body]));
  };
  const close = (code = 1000) => {
    write(8, Buffer.from([code >> 8, code & 255]));
    socket.end();
  };

  let buffer = Buffer.alloc(0);
  let parts: Buffer[] = [];
  socket.on("data", (data: Buffer) => {
    buffer = Buffer.concat([buffer, data]);
    for (;;) {
      if (buffer.length < 2) return;
      let length = buffer[1]! & 127;
      let at = 2;
      if (length === 126) [length, at] = [buffer.length < 4 ? Infinity : buffer.readUInt16BE(2), 4];
      else if (length === 127) [length, at] = [buffer.length < 10 ? Infinity : Number(buffer.readBigUInt64BE(2)), 10];
      if (buffer.length < at + 4 + length) return;
      const [first, mask] = [buffer[0]!, buffer.subarray(at, at + 4)];
      const body = Buffer.from(buffer.subarray(at + 4, at + 4 + length).map((byte, i) => byte ^ mask[i % 4]!));
      buffer = buffer.subarray(at + 4 + length);
      if ((first & 15) === 8) return close();
      if ((first & 15) > 8) continue;
      parts.push(body);
      if (!(first & 0x80)) continue;
      const frame = JSON.parse(Buffer.concat(parts).toString()) as Frame;
      parts = [];
      const found = waiting.findIndex((item) => item.type === frame.type);
      if (found >= 0) waiting.splice(found, 1)[0]!.done(frame);
      else frames.push(frame);
    }
  });
  socket.on("error", () => {});

  return {
    origin: request.headers.origin,
    send: (type, payload = {}, id = crypto.randomUUID()) => write(1, Buffer.from(JSON.stringify({ id, type, payload }))),
    next(type) {
      const found = frames.findIndex((frame) => frame.type === type);
      if (found >= 0) return Promise.resolve(frames.splice(found, 1)[0]!);
      return new Promise((done) => waiting.push({ type, done }));
    },
    close,
    closed: new Promise((done) => socket.once("close", () => done())),
  };
}

export async function fakeDesktop(port = 0) {
  const clients: Client[] = [];
  const waiting: ((client: Client) => void)[] = [];
  const sockets = new Set<Duplex>();
  const server = createServer();
  server.on("upgrade", (request, socket) => {
    sockets.add(socket);
    const client = accept(request, socket);
    const taker = waiting.shift();
    if (taker) taker(client);
    else clients.push(client);
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  const address = server.address() as { port: number };
  return {
    url: `ws://127.0.0.1:${address.port}`,
    /** The next connection. */
    client: () => (clients.length ? Promise.resolve(clients.shift()!) : new Promise<Client>((done) => waiting.push(done))),
    /** How many connections nobody has taken. */
    unseen: () => clients.length,
    stop: () => new Promise<void>((done) => {
      for (const socket of sockets) socket.destroy();
      server.close(() => done());
    }),
  };
}
