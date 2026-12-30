import { ghostCharAt } from "../../../shared/ghost";
import { STABLE } from "../../../shared/stable";
import { BOT_ACCURACY, BOT_WPM, type BotLevel } from "../../../shared/protocol";
import { charsOf, type TypingConfig } from "../../../shared/typing-rules";
import { createSlot } from "./lobby";
import type { Slot } from "./types";

/**
 * Los bots corren con un plan: al empezar la ronda se decide en qué instante
 * teclean cada carácter, igual que la grabación de un fantasma. Su avance es
 * solo leer ese plan, así que no necesitan simular teclas ni guardar nada más.
 */

const NAMES = ["Relámpago", "Canelo", "Trueno", "Pinto", "Azabache", "Lucero", "Rocinante", "Siete Leguas"];
const MOUNTS = STABLE.filter((item) => item.kind === "mount");

export function createBot(slots: readonly Slot[], level: BotLevel): Slot | null {
  const used = new Set(slots.filter((s) => !s.gone).map((s) => s.nickname));
  const free = NAMES.filter((name) => !used.has(name));
  const bot = createSlot(slots, { userId: null, guestId: null }, pick(free) ?? "Potro");
  if (!bot) return null;
  return { ...bot, bot: level, isOwner: false, isReady: true, mount: pick(MOUNTS)!.id };
}

const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/**
 * En qué letras se equivoca, en orden; una letra puede salir varias veces.
 * Nunca tantas como para quedar eliminado: siempre termina la carrera. No tropieza,
 * porque lo que pierde al fallar ya va incluido en la velocidad de su nivel.
 */
export function planMistakes({ text, mode, lives }: TypingConfig, level: BotLevel, random = Math.random): number[] {
  const max = mode === "sudden_death" ? 0 : mode === "vidas" ? lives - 1 : Infinity;
  const rate = (1 - BOT_ACCURACY[level]) * (0.8 + random() * 0.4);
  const mistakes = charsOf(text).flatMap((_, i) => {
    let here = 0;
    while (random() < rate) here += 1;
    return Array<number>(here).fill(i);
  });
  // Si hay que quitar, al azar: recortar el final dejaría limpia la última parte.
  while (mistakes.length > max) mistakes.splice(Math.floor(random() * mistakes.length), 1);
  return mistakes;
}

/** Momento de cada tecla. Más lento al empezar palabra y donde se equivoca, con variación humana. */
export function planRun(
  text: string, level: BotLevel, mistakes: readonly number[] = [], random = Math.random,
): number[] {
  const chars = charsOf(text);
  // El buen o mal día del bot: sin esto ganaría siempre el mismo nivel.
  const wpm = BOT_WPM[level] * (0.88 + random() * 0.24);
  const weights = chars.map((_, i) => (chars[i - 1] === " " ? 1.5 : 0.9) * (0.6 + random() * 0.8));
  for (const i of mistakes) weights[i]! += 1;
  const scale = (chars.length * 60_000) / (wpm * 5) / weights.reduce((a, b) => a + b, 0);
  let at = 0;
  return weights.map((w) => Math.round((at += w * scale)));
}

export const isRacingBot = (s: Slot) => s.bot !== null && s.run !== null && s.run.status === null;

/** Pone a cada bot donde le toca y devuelve los que acaban de llegar, en orden. */
export function advanceBots(slots: readonly Slot[], elapsed: number): Slot[] {
  const arrived: Slot[] = [];
  for (const slot of slots) {
    if (!isRacingBot(slot)) continue;
    const run = slot.run!;
    const index = ghostCharAt(slot.plan, elapsed);
    const { trippedUntil } = run.typing;
    const free = trippedUntil !== null && elapsed >= trippedUntil;
    const errors = slot.mistakes.filter((at) => at < index).length;
    const lives = Math.max(0, run.typing.lives - (errors - run.typing.errors));
    run.typing = { ...run.typing, index, errors, lives, ...(free ? { state: "normal", trippedUntil: null } : {}) };
    if (index >= slot.plan.length) arrived.push(slot);
  }
  return arrived.sort((a, b) => planEnd(a) - planEnd(b));
}

export const planEnd = (slot: Slot) => slot.plan[slot.plan.length - 1] ?? 0;

/** El lodo lo frena: todo lo que le faltaba se retrasa. */
export function delayBot(slot: Slot, elapsed: number, ms: number) {
  slot.plan = slot.plan.map((at) => (at > elapsed ? at + ms : at));
}
