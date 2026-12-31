import { expect, test } from "bun:test";
import { visibleLanes } from "../../src/client/lib/pack";

const order = Array.from({ length: 100 }, (_, i) => i);

test("con pocos se ven todos", () => {
  expect(visibleLanes([2, 0, 1], 0)).toEqual([2, 0, 1]);
});

test("con muchos: la punta y quienes van junto a ti, sin repetir ni quedar corto", () => {
  expect(visibleLanes(order, 50)).toEqual([0, 1, 2, 48, 49, 50, 51, 52]);
  expect(visibleLanes(order, 99)).toEqual([0, 1, 2, 95, 96, 97, 98, 99]);
  for (const me of [-1, 0, 2, 4]) expect(visibleLanes(order, me)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
});
