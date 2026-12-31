import { CROWD } from "../../../shared/constants";
import { CLOSE_FLOOD, CLOSE_REPLACED, type ServerMessage } from "../../../shared/protocol";
import type { Slot } from "./types";

interface Attachment {
  slot: number;
  conn: number;
}

/** Coalescencia de salida: 15 Hz constantes, no O(n) por pulsación. */
const TICK_INTERVAL_MS = 66;
/** Con mucha gente cada aviso pesa más y va a más conexiones: se manda más espaciado. */
const CROWD_TICK_INTERVAL_MS = 200;

/**
 * Cubo de fichas. Tras un corte de red llegan de golpe varios segundos de
 * tecleo legítimo, así que la ráfaga es amplia; lo que se limita es el ritmo
 * sostenido.
 */
const BURST = 200;
const PER_SECOND = 30;
const CHAT_BURST = 5;
const CHAT_PER_SECOND = 1;

const WATCH = "watch";
const MAX_WATCHERS = 30;

interface Bucket {
  tokens: number;
  at: number;
}

function take(buckets: Map<number, Bucket>, key: number, burst: number, perSecond: number): boolean {
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: burst, at: now };
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * perSecond);
  b.at = now;
  const ok = b.tokens >= 1;
  if (ok) b.tokens -= 1;
  buckets.set(key, b);
  return ok;
}

/** Los sockets de la sala: de quién es cada uno, envíos y límite de mensajes. */
export class RoomSockets {
  private messages = new Map<number, Bucket>();
  private chats = new Map<number, Bucket>();
  private tickTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private ctx: DurableObjectState) {}

  /**
   * Acepta el socket vigente de un slot y cierra los anteriores. Usa la API de
   * hibernación: el objeto puede irse de memoria y el socket sigue vivo.
   */
  accept(ws: WebSocket, slot: Slot) {
    for (const old of this.ctx.getWebSockets(`slot:${slot.slot}`)) {
      this.close(old, CLOSE_REPLACED, "conectado desde otra ventana");
    }
    slot.conn += 1;
    this.ctx.acceptWebSocket(ws, [`slot:${slot.slot}`]);
    ws.serializeAttachment({ slot: slot.slot, conn: slot.conn } satisfies Attachment);
    this.messages.delete(slot.slot);
  }

  /** Si de verdad hay alguien al otro lado: tras un reinicio, el estado guardado puede decir que sí sin que lo haya. */
  isOpen(slot: Slot): boolean {
    return this.ctx.getWebSockets(`slot:${slot.slot}`).length > 0;
  }

  /** Admite a alguien que solo mira. False si ya no caben más. */
  acceptWatcher(ws: WebSocket): boolean {
    if (this.ctx.getWebSockets(WATCH).length >= MAX_WATCHERS) return false;
    this.ctx.acceptWebSocket(ws, [WATCH]);
    ws.serializeAttachment({ slot: -1, conn: 0 } satisfies Attachment);
    return true;
  }

  sendToWatchers(msg: ServerMessage) {
    for (const ws of this.ctx.getWebSockets(WATCH)) this.send(ws, msg);
  }

  /** El slot de este socket, o undefined si ya lo reemplazó otro más nuevo. */
  ownerOf(ws: WebSocket, slots: readonly Slot[]): Slot | undefined {
    const att = ws.deserializeAttachment() as Attachment | null;
    return att ? slots.find((s) => s.slot === att.slot && s.conn === att.conn) : undefined;
  }

  /** Cierra a quien inunda. Descartarle mensajes lo desincronizaría sin avisar. */
  allowMessage(ws: WebSocket, slot: Slot): boolean {
    if (take(this.messages, slot.slot, BURST, PER_SECOND)) return true;
    this.close(ws, CLOSE_FLOOD, "demasiados mensajes");
    return false;
  }

  allowChat(slot: Slot): boolean {
    return take(this.chats, slot.slot, CHAT_BURST, CHAT_PER_SECOND);
  }

  send(ws: WebSocket, msg: ServerMessage) {
    this.sendRaw(ws, JSON.stringify(msg));
  }

  sendTo(slot: Slot, msg: ServerMessage) {
    for (const ws of this.ctx.getWebSockets(`slot:${slot.slot}`)) this.send(ws, msg);
  }

  broadcast(msg: ServerMessage) {
    const payload = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) this.sendRaw(ws, payload);
  }

  closeSlot(slot: Slot, code: number, reason: string) {
    for (const ws of this.ctx.getWebSockets(`slot:${slot.slot}`)) this.close(ws, code, reason);
  }

  closeAll(code: number, reason: string) {
    for (const ws of this.ctx.getWebSockets()) this.close(ws, code, reason);
  }

  close(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      // ya estaba cerrado
    }
  }

  /** Agrupa los avances de todos en un solo mensaje por intervalo. */
  scheduleTick(build: () => ServerMessage, racers: number) {
    if (this.tickTimer !== null) return;
    this.tickTimer = setTimeout(() => {
      this.tickTimer = null;
      this.broadcast(build());
    }, racers > CROWD ? CROWD_TICK_INTERVAL_MS : TICK_INTERVAL_MS);
  }

  private sendRaw(ws: WebSocket, payload: string) {
    try {
      ws.send(payload);
    } catch {
      // socket muerto: webSocketClose se encargará
    }
  }
}
