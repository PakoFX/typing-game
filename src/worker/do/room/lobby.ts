import { MAX_LIVES, MAX_PLAYERS, SILK_COLORS } from "../../../shared/constants";
import { DEFAULT_SETTINGS, type Device, type RoomSettings } from "../../../shared/protocol";
import { CATEGORIES, MIX } from "../../../shared/phrase-key";
import { DEFAULT_MOUNT, NO_HAT } from "../../../shared/stable";
import type { RoomState, Slot } from "./types";

/** Reglas de la sala: quién entra, con qué nombre y color, y quién manda. */

export const ROUND_HARD_CAP_MS = 5 * 60 * 1000;

export const COLORS: readonly string[] = SILK_COLORS.map((c) => c.hex);

export function emptyRoom(now: number): RoomState {
  return {
    roomCode: "",
    phase: "lobby",
    settings: { ...DEFAULT_SETTINGS },
    round: 0,
    seq: 0,
    roundStartAt: null,
    phraseId: null,
    text: null,
    lives: 0,
    lastActivity: now,
    matchId: null,
    roundId: null,
    ranked: null,
    daily: null,
    history: [],
    standings: [],
    lastRound: null,
    access: "code",
    password: null,
    unlocked: [],
    kicked: [],
    invited: [],
  };
}

export const SLOT_DEFAULTS = {
  mount: DEFAULT_MOUNT, tint: false, hat: NO_HAT, device: null as Device | null,
  bot: null, plan: [] as number[], mistakes: [] as number[],
};

export interface Identity {
  userId: string | null;
  guestId: string | null;
}

/** Cómo se recuerda a alguien que todavía no tiene lugar en la sala. */
export const keyOf = (who: Identity) => (who.userId !== null ? `u:${who.userId}` : `g:${who.guestId}`);

const isSame = (s: Slot, who: Identity) =>
  who.userId !== null ? s.userId === who.userId : who.guestId !== null && s.guestId === who.guestId;

/** Quien vuelve recupera SU slot, con sus puntos, en cualquier fase. */
export function findSlot(slots: readonly Slot[], who: Identity): Slot | undefined {
  return slots.find((s) => !s.gone && isSame(s, who));
}

/** Crea el slot de alguien nuevo. Null si no cabe. */
export function createSlot(slots: readonly Slot[], who: Identity, nickname: string): Slot | null {
  const present = slots.filter((s) => !s.gone);
  if (present.length >= MAX_PLAYERS) return null;

  const uses = (color: string) => present.filter((s) => s.color === color).length;
  return {
    slot: slots.reduce((max, s) => Math.max(max, s.slot), -1) + 1,
    userId: who.userId,
    guestId: who.guestId,
    nickname: uniqueNickname(slots, nickname),
    color: COLORS.reduce((a, b) => (uses(b) < uses(a) ? b : a)),
    isOwner: present.length === 0,
    isReady: false,
    connected: true,
    disconnectedAt: null,
    conn: 0,
    epoch: 0,
    gone: false,
    left: false,
    run: null,
    wpms: [],
    ...SLOT_DEFAULTS,
  };
}

export function uniqueNickname(slots: readonly Slot[], base: string, self?: Slot): string {
  const taken = new Set(slots.filter((s) => !s.gone && s !== self).map((s) => s.nickname));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base} (${i})`;
    if (!taken.has(candidate)) return candidate;
  }
  return base;
}

export function isColorFree(slots: readonly Slot[], color: string, self: Slot): boolean {
  const taken = new Set(slots.filter((s) => !s.gone && s !== self).map((s) => s.color));
  // Con más gente que colores se comparten.
  return COLORS.includes(color) && (!taken.has(color) || COLORS.every((c) => taken.has(c)));
}

/**
 * La sala siempre la manda alguien presente. Sin esto, si el dueño se iba entre
 * rondas nadie más podía iniciar la siguiente.
 */
export function ensureOwner(slots: Slot[]): boolean {
  const present = slots.filter((s) => !s.gone && !s.left && s.bot === null);
  if (present.length === 0 || present.some((s) => s.isOwner)) return false;
  for (const s of slots) s.isOwner = false;
  (present.find((s) => s.connected) ?? present[0]!).isOwner = true;
  return true;
}

export function sanitizeSettings(s: RoomSettings): RoomSettings {
  const maxSeconds = ROUND_HARD_CAP_MS / 1000;
  return {
    totalRounds: [1, 3, 5].includes(s.totalRounds) ? s.totalRounds : 3,
    timeLimitSeconds: Math.max(0, Math.min(maxSeconds, Math.trunc(s.timeLimitSeconds) || 0)),
    lang: s.lang === "en" ? "en" : "es",
    category: ([MIX, ...CATEGORIES] as string[]).includes(s.category) ? s.category : MIX,
    difficulty: ["facil", "normal", "dificil"].includes(s.difficulty) ? s.difficulty : "normal",
    mode: ["normal", "sudden_death", "vidas"].includes(s.mode) ? s.mode : "normal",
    lives: Math.max(0, Math.min(MAX_LIVES, Math.trunc(s.lives) || 0)),
    powers: s.powers === true,
  };
}

/** Deja la sala como recién abierta, con la gente que sigue en ella. */
export function resetForRematch(room: RoomState, slots: readonly Slot[]): Slot[] {
  Object.assign(room, {
    phase: "lobby", round: 0, seq: 0, roundStartAt: null, phraseId: null, text: null,
    matchId: null, roundId: null, history: [], standings: [], lastRound: null,
  } satisfies Partial<RoomState>);
  const staying = slots.filter((s) => !s.gone && !s.left);
  for (const s of staying) Object.assign(s, { run: null, wpms: [], plan: [], isReady: s.bot !== null });
  ensureOwner(staying);
  return staying;
}
