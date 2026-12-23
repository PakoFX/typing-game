import type { ClientMessage, ServerMessage } from "../../src/shared/protocol";

export type MessageType = ServerMessage["t"];
export type MessageOf<T extends MessageType> = Extract<ServerMessage, { t: T }>;

export interface RoomSocketOptions {
  base: string;
  room: string;
  name: string;
  create?: boolean;
  ranked?: boolean;
  cookie?: string;
}

export interface ConnectOptions extends RoomSocketOptions {
  /** Tiempo máximo por defecto de `waitFor` y del `welcome`. */
  timeoutMs?: number;
}

export interface RoomClient {
  ws: WebSocket;
  name: string;
  slot: number;
  inbox: ServerMessage[];
  waitFor: <T extends MessageType>(
    type: T,
    timeoutMs?: number,
  ) => Promise<MessageOf<T>>;
  send: (msg: ClientMessage) => void;
  clearInbox: () => void;
  close: () => void;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Abre el WebSocket de una sala con las cabeceras que exige el Worker. */
export function openRoomSocket(opts: RoomSocketOptions): WebSocket {
  const params = new URLSearchParams({ room: opts.room, name: opts.name });
  if (opts.create) params.set("create", "1");
  if (opts.ranked) params.set("ranked", "1");

  const url = `${opts.base.replace(/^http/, "ws")}/ws/room?${params}`;
  const headers: Record<string, string> = { Origin: opts.base };
  if (opts.cookie) headers.Cookie = opts.cookie;

  // Bun acepta `{ headers }` como segundo argumento; el tipo DOM de WebSocket
  // solo declara `protocols`, por eso el cast explícito.
  return new WebSocket(url, { headers } as unknown as string[]);
}

export function connectRoom(opts: ConnectOptions): Promise<RoomClient> {
  const { name, timeoutMs = 15000 } = opts;
  const ws = openRoomSocket(opts);
  const inbox: ServerMessage[] = [];

  interface Waiter {
    type: MessageType;
    resolve: (msg: ServerMessage) => void;
    timer?: ReturnType<typeof setTimeout>;
  }
  const waiters: Waiter[] = [];

  ws.addEventListener("message", (e: MessageEvent) => {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(String(e.data)) as ServerMessage;
    } catch {
      return;
    }
    inbox.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      const waiter = waiters[i]!;
      if (waiter.type === msg.t) {
        waiters.splice(i, 1);
        if (waiter.timer !== undefined) clearTimeout(waiter.timer);
        waiter.resolve(msg);
      }
    }
  });

  const waitFor = <T extends MessageType>(
    type: T,
    ms = timeoutMs,
  ): Promise<MessageOf<T>> => {
    const existing = inbox.find((m) => m.t === type) as MessageOf<T> | undefined;
    if (existing) return Promise.resolve(existing);

    return new Promise<MessageOf<T>>((resolve, reject) => {
      const waiter: Waiter = {
        type,
        resolve: (msg) => resolve(msg as MessageOf<T>),
      };
      waiter.timer = setTimeout(() => {
        const index = waiters.indexOf(waiter);
        if (index >= 0) waiters.splice(index, 1);
        reject(new Error(`timeout esperando '${type}' en ${name}`));
      }, ms);
      waiters.push(waiter);
    });
  };

  return new Promise<RoomClient>((resolve, reject) => {
    ws.addEventListener("error", () => reject(new Error(`ws error ${name}`)));
    ws.addEventListener("open", async () => {
      try {
        const welcome = await waitFor("welcome", timeoutMs);
        resolve({
          ws,
          name,
          slot: welcome.you.slot,
          inbox,
          waitFor,
          send: (msg) => ws.send(JSON.stringify(msg)),
          clearInbox: () => {
            inbox.length = 0;
          },
          close: () => ws.close(),
        });
      } catch (err) {
        reject(err);
      }
    });
  });
}
