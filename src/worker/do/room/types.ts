import type { StoredPassword } from "../../lib/password";
import type { BotLevel, Device, RoomAccess, RoomPhase, RoomSettings, RoundEndView, StandingView } from "../../../shared/protocol";
import type { FinishStatus, RankedEntry } from "../../../shared/scoring";
import type { TypingState } from "../../../shared/typing-rules";

/** Lo que un jugador lleva hecho en la ronda en curso. */
export interface SlotRun {
  typing: TypingState;
  /** Último frame aplicado dentro de la época. El siguiente debe ser `lastN + 1`. */
  lastN: number;
  /** Suma de los `dt` de la época: el reloj con el que el cliente mide. */
  clock: number;
  /** Milisegundo de ronda del último evento aplicado. Nunca retrocede. */
  lastAt: number;
  status: FinishStatus | null;
  finishMs: number | null;
  finishSeq: number | null;
  exitSeq: number | null;
  /**
   * Cuándo se tecleó cada carácter correcto y dónde falló. El servidor ya lo
   * necesita para derivar el avance, así que el fantasma sale gratis.
   */
  charTimes: number[];
  errorLog: [number, number][];
  /** Puntos para gastar en poderes. Una ronda empezada con la versión anterior no los trae. */
  points?: number;
  shield: boolean;
  /** Hasta cuándo no le cae más lodo, en salas con mucha gente. */
  safeUntil?: number;
}

export interface Slot {
  slot: number;
  userId: string | null;
  guestId: string | null;
  nickname: string;
  color: string;
  isOwner: boolean;
  isReady: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  /** Generación del socket vigente: el cierre de uno anterior no cuenta. */
  conn: number;
  /** Época de tecleo. Crece siempre, también entre rondas. */
  epoch: number;
  /** Salió del lobby: su sitio queda libre. */
  gone: boolean;
  /**
   * Se fue con la partida empezada, o no volvió a tiempo: conserva sus puntos y
   * puede regresar a seguir, pero no se le espera.
   */
  left: boolean;
  run: SlotRun | null;
  /** WPM de cada ronda terminada, para la media de la partida. */
  wpms: number[];
  /** Con qué está conectado ahora. */
  device: Device | null;
  mount: string;
  tint: boolean;
  hat: string;
  /** Null si es una persona. */
  bot: BotLevel | null;
  /** Solo bots: el instante de cada tecla en esta ronda. */
  plan: number[];
  /** Letras donde falla el bot. */
  mistakes: number[];
}

export interface RoomState {
  roomCode: string;
  phase: RoomPhase;
  settings: RoomSettings;
  round: number;
  /** Orden de llegada y de salida dentro de la ronda. */
  seq: number;
  roundStartAt: number | null;
  phraseId: string | null;
  /** Frases que ya salieron en la sala, también en partidas anteriores. */
  recentPhrases?: string[];
  text: string | null;
  lives: number;
  lastActivity: number;
  matchId: string | null;
  roundId: string | null;
  /** Solo en ranked: la temporada y las cuentas que emparejó el Matchmaker. */
  ranked: { seasonId: string; roster: string[] } | null;
  /** Reto del día: la fecha que se corre, o null si es otra sala. */
  daily: string | null;
  history: RankedEntry[][];
  standings: StandingView[];
  access: RoomAccess;
  password: StoredPassword | null;
  /** Quiénes ya dieron la contraseña, y a quiénes se sacó (ver `keyOf`). */
  unlocked: string[];
  kicked: string[];
  /** A quienes invitó quien manda: pasan sin contraseña ni ser sus amigos, hasta que cambie el acceso. */
  invited: string[];
  /** Cuándo se cierra la ronda en curso, desde que llega la primera persona. */
  closesAt?: number | null;
  lastRound: RoundEndView | null;
}
