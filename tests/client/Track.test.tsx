import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Track } from "../../src/client/components/Track";
import type { PlayerView, TickPlayer } from "../../src/shared/protocol";

const player = { slot: 0, nickname: "Ana", color: "#e63946", mount: "perro", hat: "ninguno", connected: true } as PlayerView;
const lane = (over: Partial<TickPlayer>) => renderToStaticMarkup(
  <Track players={[player]} textLength={10} mySlot={1} maxLives={0} power={null}
    tick={new Map([[0, { slot: 0, index: 5, state: "nitro", lives: 3, streak: 9, done: false, charge: false, shield: false, ...over }]])} />,
);

test("la racha y el tropiezo se ven en carrera y se apagan al terminar", () => {
  expect(lane({})).toContain("lane-horse nitro");
  expect(lane({})).toContain("nitro-flame");
  expect(lane({ state: "tripped" })).toContain("lane-horse tripped");
  for (const index of [5, 10]) for (const state of ["nitro", "tripped"] as const) {
    expect(lane({ done: true, index, state })).not.toMatch(/ nitro|nitro-flame| tripped/);
  }
});
