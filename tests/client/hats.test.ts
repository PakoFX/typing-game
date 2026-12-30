import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { hatStyle, stableImage } from "../../src/client/lib/hats";
import { isUnlocked, NO_HAT, shelfOf, STABLE } from "../../src/shared/stable";

test("todo lo del establo tiene dibujo, y cada sombrero su lugar en cada montura", () => {
  const items = STABLE.filter((i) => i.id !== NO_HAT);
  for (const { id } of items) expect(existsSync(`public${stableImage(id)}`)).toBe(true);
  for (const mount of items.filter((i) => i.kind === "mount")) {
    for (const hat of items.filter((i) => i.kind === "hat")) expect(hatStyle(mount.id, hat.id)).not.toBeNull();
    expect(hatStyle(mount.id, NO_HAT)).toBeNull();
  }
});

test("no hay nada repetido, y se ve primero lo ganado y luego lo más cercano", () => {
  expect(new Set(STABLE.map((i) => i.id)).size).toBe(STABLE.length);
  expect(new Set(STABLE.map((i) => i.name)).size).toBe(STABLE.length);
  const stats = { races: 9, wins: 1 };
  const shelf = shelfOf("mount", stats);
  const won = shelf.map((i) => isUnlocked(i, stats));
  expect(shelf[0]!.id).toBe("caballo");
  expect(won.lastIndexOf(true)).toBe(won.indexOf(false) - 1);
  expect(shelf[won.indexOf(false)]!.id).toBe("oveja"); // 9 de 10
});
