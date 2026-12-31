import { MUD_MS, POWER_COST, STORM_MS, type PowerKind } from "../../../shared/protocol";
import { CROWD } from "../../../shared/constants";
import { delayBot } from "./bots";
import type { Slot } from "./types";

/**
 * Con mucha gente cae lodo a cada momento y nadie podría avanzar: después de un
 * golpe se queda a salvo este tiempo.
 */
const CROWD_REST_MS = 6000;

export interface PowerHit {
  target: Slot;
  blocked: boolean;
}

/**
 * Gasta el poder y dice a quién alcanzó. Ninguno hace avanzar a nadie: solo
 * frenan o protegen, así que un récord logrado en una partida con poderes sigue
 * siendo tecleado de verdad.
 *
 * Null si no se puede usar; en ese caso el poder no se gasta.
 */
export function usePower(
  slots: readonly Slot[], me: Slot, kind: PowerKind, elapsed: number,
): PowerHit[] | null {
  const run = me.run;
  if (!run || run.status !== null || (run.points ?? 0) < POWER_COST[kind]) return null;
  const pay = () => { run.points! -= POWER_COST[kind]; };

  if (kind === "shield") {
    if (run.shield) return null;
    pay();
    run.shield = true;
    return [{ target: me, blocked: false }];
  }

  if (kind === "storm") {
    const rivals = slots.filter((s) => isRacingRival(s, me) && !isSafe(slots, s, elapsed));
    if (rivals.length === 0) return null;
    pay();
    return rivals.map((target) => ({ target, blocked: !splash(target, elapsed, STORM_MS) }));
  }

  const target = pickTarget(slots, me, elapsed);
  if (!target) return null;
  pay();
  return [{ target, blocked: !splash(target, elapsed, MUD_MS) }];
}

const isRacingRival = (s: Slot, me: Slot) => s !== me && s.connected && s.run !== null && s.run.status === null;

const isSafe = (slots: readonly Slot[], s: Slot, elapsed: number) =>
  slots.length > CROWD && (s.run!.safeUntil ?? 0) > elapsed;

/** Frena a alguien, o le gasta el escudo. Falso si lo detuvo. */
function splash(target: Slot, elapsed: number, ms: number): boolean {
  const hit = target.run!;
  if (hit.shield) {
    hit.shield = false;
    return false;
  }
  // Si ya estaba parado no se suman: cuenta lo que termine más tarde.
  const from = Math.max(elapsed, hit.lastAt);
  const until = Math.max(hit.typing.trippedUntil ?? 0, from + ms);
  hit.safeUntil = until + CROWD_REST_MS;
  if (target.bot) delayBot(target, elapsed, until - Math.max(from, hit.typing.trippedUntil ?? 0));
  // Es el mismo tropiezo de las reglas: el cliente ya sabe respetarlo.
  hit.typing = { ...hit.typing, state: "tripped", trippedUntil: until };
  return true;
}

/** El rival que va justo delante; si vas primero, el que te pisa los talones. */
function pickTarget(slots: readonly Slot[], me: Slot, elapsed: number): Slot | null {
  const mine = me.run!.typing.index;
  const rivals = slots.filter((s) =>
    isRacingRival(s, me) && !isSafe(slots, s, elapsed) && (s.run!.typing.trippedUntil ?? 0) <= elapsed);
  const gap = (s: Slot) => s.run!.typing.index - mine;
  const ahead = rivals.filter((s) => gap(s) >= 0).sort((a, b) => gap(a) - gap(b));
  const behind = rivals.filter((s) => gap(s) < 0).sort((a, b) => gap(b) - gap(a));
  return ahead[0] ?? behind[0] ?? null;
}
