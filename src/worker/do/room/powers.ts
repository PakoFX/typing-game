import type { PowerKind } from "../../../shared/protocol";
import { delayBot } from "./bots";
import type { Slot } from "./types";

/** Cuánto dura parado quien recibe el lodo. */
export const MUD_MS = 1500;

export interface PowerResult {
  target: Slot;
  blocked: boolean;
}

/**
 * Gasta el poder. Ninguno hace avanzar a nadie: solo frenan o protegen, así que
 * un récord logrado en una partida con poderes sigue siendo tecleado de verdad.
 *
 * Null si no se puede usar; en ese caso el poder no se gasta.
 */
export function usePower(
  slots: readonly Slot[], me: Slot, kind: PowerKind, elapsed: number,
): PowerResult | null {
  const run = me.run;
  if (!run || run.status !== null || !run.charge) return null;

  if (kind === "shield") {
    if (run.shield) return null;
    run.charge = false;
    run.shield = true;
    return { target: me, blocked: false };
  }

  const target = pickTarget(slots, me, elapsed);
  if (!target) return null;
  run.charge = false;

  const hit = target.run!;
  if (hit.shield) {
    hit.shield = false;
    return { target, blocked: true };
  }
  if (target.bot) delayBot(target, elapsed, MUD_MS);
  // Es el mismo tropiezo de las reglas: el cliente ya sabe respetarlo.
  hit.typing = {
    ...hit.typing, state: "tripped", trippedUntil: Math.max(elapsed, hit.lastAt) + MUD_MS,
  };
  return { target, blocked: false };
}

/** El rival que va justo delante; si vas primero, el que te pisa los talones. */
function pickTarget(slots: readonly Slot[], me: Slot, elapsed: number): Slot | null {
  const mine = me.run!.typing.index;
  const rivals = slots.filter((s) =>
    s !== me && s.run !== null && s.run.status === null && (s.run.typing.trippedUntil ?? 0) <= elapsed);
  const gap = (s: Slot) => s.run!.typing.index - mine;
  const ahead = rivals.filter((s) => gap(s) >= 0).sort((a, b) => gap(a) - gap(b));
  const behind = rivals.filter((s) => gap(s) < 0).sort((a, b) => gap(b) - gap(a));
  return ahead[0] ?? behind[0] ?? null;
}
