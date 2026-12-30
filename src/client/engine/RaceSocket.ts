import {
  CLOSE_FLOOD, CLOSE_KICKED, CLOSE_REPLACED, PROTOCOL_VERSION, type ClientMessage, type RoomAccess, type ServerMessage,
} from "../../shared/protocol";
import { thisDevice } from "../lib/device";

export type SocketStatus = "connecting" | "reconnecting" | "open" | "closed";

export interface RoomEntry {
  roomCode: string;
  name: string;
  create: boolean;
  ranked?: boolean;
  daily?: boolean;
  /** Solo mirar, sin ocupar lugar. */
  watch?: boolean;
  /** Al abrirla: quién podrá entrar. */
  access?: RoomAccess;
  password?: string;
}

interface RaceSocketOptions extends RoomEntry {
  onMessage: (msg: ServerMessage) => void;
  onStatus: (status: SocketStatus, detail?: string) => void;
}

/** Se puede volver mientras la carrera siga: se insiste cerca de dos minutos. */
const RETRIES = [500, 1000, 2000, 4000, ...Array<number>(14).fill(8000)];

export class RaceSocket {
  private ws: WebSocket | null = null;
  private pingTimer?: ReturnType<typeof setInterval>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private attempt = 0;
  private pingSeq = 0;
  private clockOffset = 0;
  private bestRtt = Infinity;
  private welcomed = false;
  private accessSent = false;
  private epoch?: number;

  constructor(private opts: RaceSocketOptions) {}

  connect() {
    this.close();
    this.attempt = 0;
    this.opts.onStatus("connecting");
    this.open(this.opts.create);
  }

  private open(create: boolean) {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const params = new URLSearchParams({ room: this.opts.roomCode, name: this.opts.name });
    params.set("device", thisDevice());
    if (create) params.set("create", "1");
    for (const flag of ["ranked", "daily", "watch"] as const) {
      if (this.opts[flag]) params.set(flag, "1");
    }

    const ws = new WebSocket(`${proto}//${location.host}/ws/room?${params}`);
    this.ws = ws;
    this.bestRtt = Infinity;

    ws.addEventListener("open", () => {
      if (this.ws !== ws) return;
      this.ping();
      this.pingTimer = setInterval(() => this.ping(), 5000);
    });

    ws.addEventListener("message", (e) => {
      if (this.ws !== ws) return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.t === "pong") {
        const now = performance.now();
        const rtt = now - msg.tc;
        if (rtt < this.bestRtt) {
          this.bestRtt = rtt;
          this.clockOffset = msg.ts + rtt / 2 - now;
        }
        return;
      }
      if (msg.t === "roomClosed") {
        this.close();
        this.opts.onStatus("closed", `Sala cerrada: ${msg.reason}`);
        return;
      }
      if (msg.t === "welcome") {
        if (msg.version !== PROTOCOL_VERSION) {
          this.close();
          this.opts.onStatus("closed", "Versión incompatible. Recarga la página.");
          return;
        }
        // Una sala nueva nace «solo con código»: nadie entra antes de que se aplique esto.
        const { create, access, password } = this.opts;
        if (create && access && !this.accessSent) this.send({ t: "access", access, password });
        this.accessSent = true;
        this.welcomed = true;
        this.attempt = 0;
        this.epoch = msg.race?.epoch;
      }
      if (msg.t === "countdown" || msg.t === "welcome") {
        if (this.bestRtt === Infinity) this.clockOffset = msg.serverTime - performance.now();
      }
      if (msg.t === "correction" || msg.t === "countdown") this.epoch = msg.epoch;
      if (msg.t === "roundEnd") this.epoch = undefined;
      this.opts.onMessage(msg);
    });

    ws.addEventListener("error", () => {
      if (this.ws !== ws) return;
      // El evento close posterior trae el código que decide el reintento.
      this.welcomed = false;
      this.opts.onStatus("reconnecting");
    });

    ws.addEventListener("close", (e) => {
      if (this.ws !== ws) return;
      this.release();
      const delay = RETRIES[this.attempt];
      if (e.code === CLOSE_REPLACED || e.code === CLOSE_FLOOD || e.code === CLOSE_KICKED || e.code === 1000 || delay === undefined) {
        const reason = e.code === CLOSE_REPLACED ? "Otra pestaña tomó tu lugar."
          : e.code === CLOSE_FLOOD ? "Demasiados mensajes." : e.reason || "Conexión cerrada.";
        this.opts.onStatus("closed", reason);
        return;
      }
      this.attempt++;
      this.opts.onStatus("reconnecting");
      this.retryTimer = setTimeout(() => this.open(false), delay);
    });
  }

  private ping() {
    this.send({ t: "ping", n: ++this.pingSeq, tc: performance.now() });
  }

  serverNow() {
    return performance.now() + this.clockOffset;
  }

  canType(epoch: number) {
    return this.welcomed && this.epoch === epoch && this.ws?.readyState === WebSocket.OPEN;
  }

  send(msg: ClientMessage) {
    if (msg.t === "keys" && !this.canType(msg.epoch)) return;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private release() {
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    this.ws = null;
    this.welcomed = false;
    this.epoch = undefined;
  }

  close() {
    const ws = this.ws;
    this.release();
    ws?.close();
  }
}
