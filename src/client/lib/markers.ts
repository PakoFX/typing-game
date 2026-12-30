import type { RoomState } from "../state/roomReducer";

/** Dónde va cada rival dentro de la frase. */
export function rivalMarkers({ tick, players, mySlot }: Pick<RoomState, "tick" | "players" | "mySlot">) {
  return [...tick.values()].filter((t) => t.slot !== mySlot && !t.done).map((t) => ({
    // Un bot avanza en fracciones para galopar suave; su punto va bajo la letra que toca.
    slot: t.slot, index: Math.floor(t.index),
    color: players.find((p) => p.slot === t.slot)?.color ?? "#91a396",
  }));
}
