import { runInDurableObject } from "cloudflare:test";
import { env as rawEnv, exports } from "cloudflare:workers";
import { ulid } from "../../src/shared/ids";
import type { ServerMessage } from "../../src/shared/protocol";
import type { RaceRoom } from "../../src/worker/do/RaceRoom";
import type { RoomState, Slot } from "../../src/worker/do/room/types";
import type { Env } from "../../src/worker/index";

export const env = rawEnv as unknown as Env;
export const worker = (exports as unknown as { default: Fetcher }).default;
export const ORIGIN = "https://juego.test";

type Msg<T extends ServerMessage["t"]> = Extract<ServerMessage, { t: T }>;

/** Un jugador conectado a la sala, con su buzón. */
export class Player {
  readonly inbox: ServerMessage[] = [];
  closed: { code: number } | null = null;
  private n = 0;

  constructor(readonly ws: WebSocket) {
    ws.accept();
    ws.addEventListener("message", (e) => { this.inbox.push(JSON.parse(String(e.data))); });
    ws.addEventListener("close", (e) => { this.closed = { code: e.code }; });
  }

  send(msg: object) {
    this.ws.send(JSON.stringify(msg));
  }

  last<T extends ServerMessage["t"]>(t: T): Msg<T> | undefined {
    return this.inbox.filter((m): m is Msg<T> => m.t === t).pop();
  }

  async wait<T extends ServerMessage["t"]>(t: T, from = 0): Promise<Msg<T>> {
    return until(() => this.inbox.slice(from).filter((m): m is Msg<T> => m.t === t).pop(), t);
  }

  /** Teclea bien el trozo dado, con la época vigente y en frames de tamaño válido. */
  type(text: string, epoch: number, dt = 0) {
    const chars = [...text];
    for (let i = 0; i < chars.length; i += 100) {
      const ev = chars.slice(i, i + 100).flatMap((c) => [dt, c.codePointAt(0)!]);
      this.send({ t: "keys", epoch, n: ++this.n, ev });
    }
  }

  newEpoch() {
    this.n = 0;
  }
}

export async function until<T>(get: () => T | undefined | null | false, what: string): Promise<T> {
  for (let i = 0; i < 200; i++) {
    const value = get();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`no llegó: ${what}`);
}

export const roomStub = (code: string) => env.RACE_ROOM.get(env.RACE_ROOM.idFromName(code));

export interface JoinOptions {
  guest?: string;
  user?: string;
  ranked?: { seasonId: string; roster: string[] };
  daily?: boolean;
  watch?: boolean;
  device?: string;
}

/** Entra directo al Durable Object, como si el Worker ya hubiera autenticado. */
export async function tryJoin(code: string, name: string, opts: JoinOptions = {}) {
  return roomStub(code).fetch(`${ORIGIN}/ws/room?room=${code}&create=1&device=${opts.device ?? ""}`, {
    headers: {
      upgrade: "websocket",
      "x-auth-user": opts.user ?? "",
      "x-auth-guest": opts.user ? "" : (opts.guest ?? name),
      "x-auth-name": name,
      "x-daily": opts.daily ? "1" : "",
      "x-watch": opts.watch ? "1" : "",
      "x-ranked": opts.ranked ? JSON.stringify(opts.ranked) : "",
    },
  });
}

export async function join(code: string, name: string, opts: JoinOptions = {}): Promise<Player> {
  const res = await tryJoin(code, name, opts);
  if (!res.webSocket) throw new Error(`no entró: ${res.status} ${await res.text()}`);
  const player = new Player(res.webSocket);
  await player.wait("welcome");
  return player;
}

export interface Internals {
  nextPhrase(): Promise<{ id: string; text: string } | null>;
  handleLeave(slot: unknown): Promise<void>;
  room: RoomState;
  slots: Slot[];
  save(): Promise<void>;
  onTimer(kind: string): Promise<void>;
  alarm(): Promise<void>;
  startNextRound(): Promise<void>;
  sockets: { isOpen(slot: unknown): boolean };
  timers: { due: Record<string, number>; set(kind: string, at: number): Promise<void> };
  persistence: { drain(): Promise<void>; pending: boolean };
}

/** Acceso al interior de la sala: para adelantar el reloj sin esperar de verdad. */
export function inside<T>(code: string, fn: (room: Internals, state: DurableObjectState) => T | Promise<T>) {
  return runInDurableObject(roomStub(code) as DurableObjectStub<RaceRoom>, (instance, state) =>
    fn(instance as unknown as Internals, state));
}

/** Abre la salida como si la ronda llevara `elapsed` ms corriendo. */
export async function openGate(code: string, elapsed = 60_000) {
  await inside(code, async (room) => {
    room.room.roundStartAt = Date.now() - elapsed;
    await room.onTimer("gun");
  });
}

export async function createUser(name: string): Promise<string> {
  const id = ulid();
  await env.DB.prepare(
    `INSERT INTO users (id, username, username_norm, password_hash, password_salt, kdf_iterations, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, 1, 0, 0)`,
  ).bind(id, name, `${name}-${id}`.toLowerCase(), new Uint8Array(32), new Uint8Array(16)).run();
  return id;
}

export const one = <T>(sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args).first<T>();
