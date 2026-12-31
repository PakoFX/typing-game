import { MAX_RANKED_PLAYERS } from "../../shared/constants";
import { MIN_RANKED_PLAYERS } from "../../shared/elo";

/** Reglas de emparejamiento, sin estado ni reloj propios. */

export interface Waiting {
  userId: string;
  rating: number;
  since: number;
  /** Última señal de vida: la pantalla de la cola pregunta cada 2 s. */
  seenAt: number;
}

export const MAX_WAIT_MS = 45_000;
export const ABSENT_MS = 15_000;

const longestWaiting = (queue: readonly Waiting[]) =>
  queue.reduce<Waiting | null>((a, b) => (a && a.since <= b.since ? a : b), null);

/** Desde cuándo bastan 2: lo marca quien más lleva esperando. */
export function pairAt(queue: readonly Waiting[]): number | null {
  const oldest = longestWaiting(queue);
  return oldest && oldest.since + MAX_WAIT_MS;
}

/**
 * El grupo que puede empezar ya, o null.
 *
 * Se espera a MIN_RANKED_PLAYERS. Pasado MAX_WAIT_MS bastan 2: una partida de 2
 * es peor para el Elo que una de 4, pero una cola eterna es peor que las dos.
 * Manda quien más lleva esperando, con los de rating más cercano al suyo.
 */
export function pickGroup(queue: readonly Waiting[], now: number): Waiting[] | null {
  const oldest = longestWaiting(queue);
  if (!oldest) return null;

  const enough = now - oldest.since >= MAX_WAIT_MS ? 2 : MIN_RANKED_PLAYERS;
  if (queue.length < enough) return null;

  return [...queue]
    .sort((a, b) =>
      Math.abs(a.rating - oldest.rating) - Math.abs(b.rating - oldest.rating) || a.since - b.since)
    .slice(0, MAX_RANKED_PLAYERS);
}
