import { expect, test } from "bun:test";
import type { PlayerView, TickPlayer } from "../../src/shared/protocol";
import { rivalMarkers } from "../../src/client/lib/markers";

const at = (slot: number, index: number, done = false) => ({ slot, index, done }) as TickPlayer;

test("cada rival en carrera tiene su punto en una letra, también los bots", () => {
  const players = [{ slot: 1, color: "red" }, { slot: 2, color: "blue" }] as PlayerView[];
  const tick = new Map([at(0, 9), at(1, 4), at(2, 7.63), at(3, 20, true)].map((t) => [t.slot, t]));
  expect(rivalMarkers({ tick, players, mySlot: 0 })).toEqual([
    { slot: 1, index: 4, color: "red" },
    { slot: 2, index: 7, color: "blue" },
  ]);
});
