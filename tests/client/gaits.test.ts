import { expect, test } from "bun:test";
import { figureOf, RUNS } from "../../src/client/lib/gaits";
import { STABLE } from "../../src/shared/stable";

const css = await Bun.file(new URL("../../src/client/styles/gaits.css", import.meta.url)).text();
const mounts = STABLE.filter((i) => i.kind === "mount").map((i) => i.id);

test("cada montura tiene su propio paso, con recortes dentro del dibujo", () => {
  expect(Object.keys(RUNS).sort()).toEqual([...mounts].sort());
  for (const [id, { gait, beat, parts }] of Object.entries(RUNS)) {
    expect(css).toContain(`@keyframes gait-${gait} `);
    expect(beat).toBeGreaterThan(50);
    for (const { move, box: [x0, y0, x1, y1] } of parts) {
      expect(css).toContain(`@keyframes part-${move} `);
      expect([id, x0 >= 0 && x0 < x1 && x1 <= 100, y0 >= 0 && y0 < y1 && y1 <= 100]).toEqual([id, true, true]);
    }
  }
});

test("no hay dos que corran igual", () => {
  const steps = mounts.map((id) => JSON.stringify(RUNS[id]));
  expect(new Set(steps).size).toBe(mounts.length);
  expect(figureOf("no-existe").gait).toEqual(figureOf("caballo").gait);
});
