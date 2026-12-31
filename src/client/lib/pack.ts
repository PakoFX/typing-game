import type { PlayerView, TickPlayer } from "../../shared/protocol";
import { CROWD } from "../../shared/constants";

const LEADERS = 3;

/** Del primero al último en este momento. A igual avance, el orden de la lista. */
export function raceOrder(players: readonly PlayerView[], tick: ReadonlyMap<number, TickPlayer>): number[] {
  const index = (slot: number) => tick.get(slot)?.index ?? 0;
  return players.map((p) => p.slot).sort((a, b) => index(b) - index(a));
}

/**
 * Los carriles que caben cuando corren muchos: la punta y quienes van junto a ti,
 * en orden de carrera. Quien mira sin correr ve a los primeros.
 */
export function visibleLanes(order: readonly number[], mySlot: number): number[] {
  if (order.length <= CROWD) return [...order];
  const mine = order.indexOf(mySlot);
  const near = CROWD - LEADERS;
  const from = Math.max(LEADERS, Math.min(order.length - near, mine - Math.floor(near / 2)));
  return [...order.slice(0, LEADERS), ...order.slice(from, from + near)];
}
