import { expect, test } from "bun:test";
import { countdown } from "../../src/client/lib/format";

test("la cuenta regresiva redondea hacia arriba y no baja de cero", () => {
  expect([45_000, 44_001, 9_000, 1, 0, -500, 61_000].map(countdown))
    .toEqual(["0:45", "0:45", "0:09", "0:01", "0:00", "0:00", "1:01"]);
});
