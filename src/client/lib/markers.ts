import { CROWD } from "../../shared/constants";
import type { RoomState } from "../state/roomReducer";

/** Dónde va cada rival dentro de la frase. */
export function rivalMarkers({ tick, players, mySlot }: Pick<RoomState, "tick" | "players" | "mySlot">) {
  let rivals = [...tick.values()].filter((t) => t.slot !== mySlot && !t.done);
  if (rivals.length > CROWD) {
    // Con mucha gente la frase se llenaría de puntos: solo los más cercanos.
    const mine = tick.get(mySlot)?.index ?? Infinity;
    const near = new Set([...rivals].sort((a, b) => Math.abs(a.index - mine) - Math.abs(b.index - mine)
      || b.index - a.index).slice(0, CROWD));
    rivals = rivals.filter((t) => near.has(t));
  }
  return rivals.map((t) => ({
    // Un bot avanza en fracciones para galopar suave; su punto va bajo la letra que toca.
    slot: t.slot, index: Math.floor(t.index),
    color: players.find((p) => p.slot === t.slot)?.color ?? "#91a396",
  }));
}
