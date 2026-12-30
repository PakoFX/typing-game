import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { RaceSocket, type SocketStatus } from "../../src/client/engine/RaceSocket";
import { PROTOCOL_VERSION, type ServerMessage } from "../../src/shared/protocol";

const original = globalThis.WebSocket;
const { matchMedia } = globalThis;
const locationDescriptor = Object.getOwnPropertyDescriptor(globalThis, "location");
const sockets: FakeSocket[] = [];

class FakeSocket extends EventTarget {
  static OPEN = 1;
  readyState = 1;
  sent: string[] = [];
  constructor(public url: string) {
    super();
    sockets.push(this);
  }
  send(data: string) { this.sent.push(data); }
  message(msg: object) {
    this.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify(msg) }));
  }
  close(code = 1000) {
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason: "" }));
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  sockets.length = 0;
  Object.assign(globalThis, { WebSocket: FakeSocket, location: new URL("https://local.invalid"), matchMedia: () => ({ matches: true }) });
});

afterEach(() => {
  Object.assign(globalThis, { WebSocket: original, matchMedia });
  if (locationDescriptor) Object.defineProperty(globalThis, "location", locationDescriptor);
  else Reflect.deleteProperty(globalThis, "location");
  jest.useRealTimers();
});

function connect() {
  const statuses: SocketStatus[] = [];
  const messages: ServerMessage[] = [];
  const socket = new RaceSocket({
    roomCode: "ABC123", name: "Eva", create: true,
    onStatus: status => statuses.push(status),
    onMessage: msg => messages.push(msg),
  });
  socket.connect();
  return { socket, statuses, messages, ws: sockets[0]! };
}

test("reconecta sin crear sala y bloquea la entrada hasta welcome", () => {
  const { socket, ws, messages } = connect();
  const welcome = { t: "welcome", version: PROTOCOL_VERSION, serverTime: 500, race: { epoch: 2 } };
  ws.dispatchEvent(new Event("open"));
  expect(ws.url).toContain("create=1");
  expect(ws.url).toContain("device=phone");
  expect(socket.canType(2)).toBe(false);
  ws.message(welcome);
  expect(socket.canType(2)).toBe(true);
  ws.close(1006);
  expect(socket.canType(2)).toBe(false);
  jest.advanceTimersByTime(499);
  expect(sockets).toHaveLength(1);
  jest.advanceTimersByTime(1);
  expect(sockets).toHaveLength(2);
  const next = sockets[1]!;
  expect(next.url).not.toContain("create=");
  next.dispatchEvent(new Event("open"));
  expect(socket.canType(2)).toBe(false);
  next.message(welcome);
  ws.message({ t: "correction", epoch: 4 });
  ws.close(4001);
  ws.dispatchEvent(new Event("error"));
  expect(messages).toHaveLength(2);
  expect(socket.canType(2)).toBe(true);
  next.message({ t: "correction", epoch: 3 });
  expect(socket.canType(2)).toBe(false);
  expect(socket.canType(3)).toBe(true);
  socket.close();
  expect(jest.getTimerCount()).toBe(0);
});

for (const code of [1000, 4001, 4008]) {
  test(`no reintenta el cierre ${code}`, () => {
    const { statuses, ws } = connect();
    ws.close(code);
    jest.advanceTimersByTime(30000);
    expect(sockets).toHaveLength(1);
    expect(statuses.at(-1)).toBe("closed");
  });
}

test("insiste unos dos minutos con espera creciente", () => {
  const { statuses } = connect();
  for (const delay of [500, 1000, 2000, 4000, ...Array<number>(14).fill(8000)]) {
    const n = sockets.length;
    sockets.at(-1)!.close(1011);
    jest.advanceTimersByTime(delay - 1);
    expect(sockets.length).toBe(n);
    jest.advanceTimersByTime(1);
    expect(sockets.length).toBe(n + 1);
  }
  sockets.at(-1)!.close(1006);
  expect(statuses.at(-1)).toBe("closed");
  expect(jest.getTimerCount()).toBe(0);
});

test("salir cancela un reintento pendiente", () => {
  const { socket, ws } = connect();
  ws.close(1006);
  socket.close();
  jest.advanceTimersByTime(1000);
  expect(sockets).toHaveLength(1);
});
