import type { FinishStatus } from "./scoring";
import { MAX_PLAYERS } from "./constants";
import { MIX } from "./phrase-key";
import type { RunState, TypingMode, TypingState } from "./typing-rules";

/**
 * Protocolo del Durable Object. Sustituye por completo al de PeerJS.
 *
 * El cambio de fondo: el cliente ya NO reporta resultados (`wpm`, `time`,
 * `finished`, `disqualified`, `LOSE_LIFE`). Reporta **pulsaciones**, y el
 * servidor deriva todo lo demás. Esa inversión es la que elimina de raíz los
 * bugs de ganador y cierra el agujero de confianza de LOSE_LIFE.
 */

export const PROTOCOL_VERSION = 3;
export const MAX_PLAYERS_PER_ROOM = MAX_PLAYERS;

/** Códigos de cierre propios. El cliente NO reintenta la conexión ante ninguno. */
export const CLOSE_REPLACED = 4001;
export const CLOSE_FLOOD = 4008;
export const CLOSE_KICKED = 4010;

// ---------------------------------------------------------------- ajustes

export interface RoomSettings {
  totalRounds: number;
  timeLimitSeconds: number; // 0 = sin límite
  lang: "es" | "en";
  category: string;
  difficulty: "facil" | "normal" | "dificil";
  mode: TypingMode;
  /** Solo en «vidas». 0 = según la dificultad. */
  lives: number;
  /** Lodo y escudo. Solo en partidas casuales. */
  powers: boolean;
}

/** Desde dónde se juega. Lo declara el navegador: no da ventaja, así que no hace falta comprobarlo. */
export type Device = "phone" | "pc";

export const parseDevice = (value: unknown): Device | null =>
  value === "phone" || value === "pc" ? value : null;

/** Con otra cuenta: amistad, o una solicitud suya o mía sin contestar. */
export type FriendTie = "friends" | "incoming" | "outgoing";

/** `storm` es lodo para todos los rivales a la vez. */
export type PowerKind = "mud" | "shield" | "storm";
export const POWER_KINDS: readonly PowerKind[] = ["mud", "shield", "storm"];

/** Cuánto dura parado quien recibe el lodo. */
export const MUD_MS = 1500;
export const STORM_MS = 2500;

/** Cada palabra sin error da un punto, y cada poder gasta los suyos. */
export const POWER_COST: Record<PowerKind, number> = { mud: 4, shield: 4, storm: 7 };
/** Lo más que se puede juntar: lo que cuesta el poder más caro. */
export const MAX_POINTS = 7;

/** Velocidad media de cada nivel de bot. */
export const BOT_WPM = { facil: 25, normal: 45, dificil: 75, leyenda: 110 } as const;
/** Precisión media de cada nivel de bot. */
export const BOT_ACCURACY = { facil: 0.7, normal: 0.82, dificil: 0.91, leyenda: 0.97 } as const;
export type BotLevel = keyof typeof BOT_WPM;

export const DEFAULT_SETTINGS: RoomSettings = {
  totalRounds: 3,
  timeLimitSeconds: 0,
  lang: "es",
  category: MIX,
  difficulty: "normal",
  mode: "normal",
  lives: 0,
  powers: false,
};

/** Quién puede entrar. Las de `code` no salen en la lista: hay que tener el código. */
export type RoomAccess = "public" | "password" | "friends" | "code";
export const ROOM_ACCESS: readonly RoomAccess[] = ["public", "password", "friends", "code"];
export const MAX_ROOM_PASSWORD = 40;

/** Por qué no se puede entrar a una sala. */
export type EnterRefusal =
  | "not_found" | "password_required" | "wrong_password" | "friends_only" | "kicked" | "racing" | "full";

export type RoomPhase = "lobby" | "countdown" | "running" | "scoring" | "intermission" | "ended";

export interface PlayerView {
  slot: number;
  nickname: string;
  color: string;
  isOwner: boolean;
  isGuest: boolean;
  isReady: boolean;
  connected: boolean;
  totalPoints: number;
  isBot: boolean;
  /** Identificadores de src/shared/stable.ts. */
  /** Null: un bot, o una página abierta desde antes de que esto existiera. */
  device: Device | null;
  mount: string;
  /** La montura va teñida con `color`. */
  tint: boolean;
  hat: string;
}

// ------------------------------------------------------- cliente → servidor

export type ClientMessage =
  | { t: "ping"; n: number; tc: number }
  | { t: "setName"; name: string }
  | { t: "setColor"; color: string }
  /** Teñir la montura con el color elegido, o dejarla al natural. */
  | { t: "setTint"; on: boolean }
  | { t: "ready"; ready: boolean }
  | { t: "settings"; settings: Partial<RoomSettings> }
  | { t: "start" }
  /**
   * El mensaje central. `ev` es una lista plana [dt, code, dt, code, ...]:
   * dt en ms desde el evento anterior, code >= 0 es el punto de código tecleado,
   * -1 error, -2 backspace. El servidor ya tiene la frase; no necesita los
   * caracteres reales para saber si acertaste.
   *
   * `epoch` es la época que dio el último `countdown`, `correction` o `welcome`;
   * `n` numera los frames desde 1 dentro de esa época. Un hueco en `n` o una
   * época vieja delatan que el cliente predice sobre un estado que ya no vale.
   */
  | { t: "keys"; epoch: number; n: number; ev: number[] }
  | { t: "chat"; text: string }
  | { t: "addBot"; level: BotLevel }
  | { t: "removeBot"; slot: number }
  /** Quien manda decide quién entra. Con `password`, la contraseña nueva. */
  | { t: "access"; access: RoomAccess; password?: string }
  /** Saca a una persona de la sala; ya no puede volver a entrar. */
  | { t: "kick"; slot: number }
  /** Quien organiza le pasa el mando a otra persona. */
  | { t: "handOver"; slot: number }
  /** Al terminar la partida, el anfitrión empieza otra con la misma gente. */
  | { t: "rematch" }
  /** Al terminar la partida, cualquier jugador lleva a todos de vuelta a la sala. */
  | { t: "toLobby" }
  | { t: "power"; kind: PowerKind }
  /** Se rinde en esta ronda, pero sigue en la partida. */
  | { t: "giveUp" }
  | { t: "leave" };

// ------------------------------------------------------- servidor → cliente

export interface RoundResultView {
  slot: number;
  nickname: string;
  status: FinishStatus;
  rank: number;
  points: number;
  /** null si no terminó. El cliente muestra la etiqueta del status, nunca un 0. */
  finishMs: number | null;
  wpm: number;
  accuracy: number;
  errors: number;
  charsTyped: number;
}

export interface StandingView {
  slot: number;
  nickname: string;
  rank: number;
  totalPoints: number;
  rankDelta: number;
}

export interface TickPlayer {
  slot: number;
  index: number;
  state: RunState;
  lives: number;
  streak: number;
  done: boolean;
  /** Tiene un poder listo para usar. */
  charge: boolean;
  /** Puntos para poderes. `charge` queda para las páginas abiertas desde antes de que existieran. */
  points?: number;
  shield: boolean;
}

/** Lo que hace falta para pintar una ronda en curso, también al reconectarse. */
export interface RoundView {
  /** Instante absoluto del RELOJ DEL SERVIDOR en que se abre la salida. */
  startAt: number;
  text: string;
  phraseId: string;
  round: number;
  totalRounds: number;
  lives: number;
}

/** Estado oficial del jugador. Sustituye por completo a la predicción local. */
export interface OfficialTyping {
  epoch: number;
  typing: TypingState;
}

export interface RoundEndView {
  round: number;
  results: RoundResultView[];
  standings: StandingView[];
  hasNextRound: boolean;
  totalRounds: number;
  /** Quien ganó la partida porque todos sus rivales se fueron. */
  walkover?: number | null;
}

export interface PowerView {
  kind: PowerKind;
  from: number;
  /** Con `storm` es -1: a quiénes alcanzó va en `hits`. */
  to: number;
  blocked: boolean;
  hits?: { slot: number; blocked: boolean }[];
}

export type ServerMessage =
  | {
      t: "welcome";
      version: number;
      you: { slot: number; userId: string | null };
      roomCode: string;
      phase: RoomPhase;
      settings: RoomSettings;
      /** Quien viene de una página anterior no lo conoce: por eso es opcional. */
      access?: RoomAccess;
      players: PlayerView[];
      round: number;
      serverTime: number;
      ranked: boolean;
      /** Reto del día: se corre a solas y la frase es la misma para todos. */
      daily: boolean;
      /** Solo mira: no tiene caballo ni puede mandar nada. `you.slot` es -1. */
      watching: boolean;
      /** Solo en countdown/running: la ronda en curso y tu estado en ella. */
      race: (RoundView & OfficialTyping) | null;
      /** Como en `finished`, para quien vuelve a media ronda. */
      closesAt?: number | null;
      /** Solo en intermission/ended: el último cierre. */
      lastRound: RoundEndView | null;
    }
  | { t: "pong"; n: number; tc: number; ts: number }
  | { t: "players"; players: PlayerView[] }
  | { t: "settings"; settings: RoomSettings; access?: RoomAccess }
  | ({ t: "countdown"; serverTime: number; epoch: number; settings: RoomSettings } & RoundView)
  /**
   * Con `moved`, `players` trae solo a quien cambió en algo más que su avance, y
   * `moved` a los que nada más avanzaron: slot, índice, slot, índice…
   */
  | { t: "tick"; ts: number; players: TickPlayer[]; moved?: number[] }
  /** `closesAt`: ya llegó alguien; a esa hora del servidor se cierra la ronda para los demás. */
  | { t: "finished"; slot: number; rank: number; finishMs: number; wpm: number; closesAt?: number | null }
  | ({ t: "roundEnd" } & RoundEndView)
  | ({ t: "power" } & PowerView)
  | { t: "chat"; slot: number; nickname: string; color: string; text: string; ts: number }
  /**
   * El servidor no aplicó algo que mandaste. Adopta `typing`, tira lo pendiente
   * y sigue con la época nueva y `n` desde 1. Lo que ya iba en vuelo con la
   * época anterior se ignora: se calculó sobre un estado que no existió.
   */
  | ({ t: "correction" } & OfficialTyping)
  | { t: "error"; code: string; message: string }
  | { t: "roomClosed"; reason: string };

// ---------------------------------------------------------------- validación

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const MAX_KEY_EVENTS_PER_FRAME = 128;

/**
 * Valida un mensaje entrante. El DO trata todo lo que llega por el socket como
 * hostil: un cliente puede mandar cualquier cosa, incluso sin ser malicioso
 * (versión vieja, extensión, proxy que trunca).
 */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== "string" || raw.length > 8192) return null;

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(data)) return null;

  switch (data.t) {
    case "ping":
      return typeof data.n === "number" && typeof data.tc === "number"
        ? { t: "ping", n: data.n, tc: data.tc }
        : null;

    case "setName":
      return typeof data.name === "string" ? { t: "setName", name: data.name } : null;

    case "setColor":
      return typeof data.color === "string" && data.color.length <= 64
        ? { t: "setColor", color: data.color }
        : null;

    case "setTint":
      return typeof data.on === "boolean" ? { t: "setTint", on: data.on } : null;

    case "ready":
      return typeof data.ready === "boolean" ? { t: "ready", ready: data.ready } : null;

    case "settings":
      return isObj(data.settings) ? { t: "settings", settings: data.settings } : null;

    case "start":
      return { t: "start" };

    case "rematch":
      return { t: "rematch" };

    case "toLobby":
      return { t: "toLobby" };

    case "addBot":
      return typeof data.level === "string" && Object.hasOwn(BOT_WPM, data.level)
        ? { t: "addBot", level: data.level as BotLevel }
        : null;

    case "removeBot":
      return Number.isSafeInteger(data.slot) ? { t: "removeBot", slot: data.slot as number } : null;

    case "kick":
    case "handOver":
      return Number.isSafeInteger(data.slot) ? { t: data.t, slot: data.slot as number } : null;

    case "access": {
      if (!ROOM_ACCESS.includes(data.access as RoomAccess)) return null;
      const password = typeof data.password === "string" ? data.password : undefined;
      if (password !== undefined && password.length > MAX_ROOM_PASSWORD) return null;
      return { t: "access", access: data.access as RoomAccess, password };
    }

    case "power":
      return POWER_KINDS.includes(data.kind as PowerKind) ? { t: "power", kind: data.kind as PowerKind } : null;

    case "keys": {
      if (!Number.isSafeInteger(data.n) || !Number.isSafeInteger(data.epoch)) return null;
      if (!Array.isArray(data.ev)) return null;
      // Pares [dt, code]: longitud impar significa mensaje corrupto.
      if (data.ev.length % 2 !== 0) return null;
      if (data.ev.length > MAX_KEY_EVENTS_PER_FRAME * 2) return null;
      if (!data.ev.every((x) => typeof x === "number" && Number.isFinite(x))) return null;
      return { t: "keys", epoch: data.epoch as number, n: data.n as number, ev: data.ev as number[] };
    }

    case "chat":
      return typeof data.text === "string" ? { t: "chat", text: data.text } : null;

    case "giveUp":
      return { t: "giveUp" };

    case "leave":
      return { t: "leave" };

    default:
      return null;
  }
}

/** Convierte el formato de cable [dt, code, ...] a eventos con tiempo absoluto de ronda. */
export function decodeKeyEvents(ev: number[], baseMs: number): { at: number; code: number }[] {
  const out: { at: number; code: number }[] = [];
  let at = baseMs;
  for (let i = 0; i < ev.length; i += 2) {
    // dt negativo retrocedería el reloj de ronda: se aplana a 0.
    at += Math.max(0, ev[i]!);
    out.push({ at, code: Math.trunc(ev[i + 1]!) });
  }
  return out;
}

/** Respuesta de /api/ranked/queue y /api/ranked/status. */
export interface QueueStatus {
  status: "queued" | "matched" | "idle";
  roomCode: string | null;
  waiting: number;
  /** Cuánto falta para que basten 2 jugadores; 0 si ya bastan, null fuera de la cola. */
  pairInMs: number | null;
}

/** Respuesta de /api/daily. */
export interface DailyBoard {
  day: string;
  rows: { username: string; finishMs: number; wpm: number; accuracy: number; attempts: number }[];
  mine: { finishMs: number; wpm: number; attempts: number; place: number } | null;
}
