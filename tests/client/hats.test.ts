import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { hatStyle, stableImage } from "../../src/client/lib/hats";
import { NO_HAT, STABLE } from "../../src/shared/stable";

test("todo lo del establo tiene dibujo, y cada sombrero su lugar en cada montura", () => {
  const items = STABLE.filter((i) => i.id !== NO_HAT);
  for (const { id } of items) expect(existsSync(`public${stableImage(id)}`)).toBe(true);
  for (const mount of items.filter((i) => i.kind === "mount")) {
    for (const hat of items.filter((i) => i.kind === "hat")) expect(hatStyle(mount.id, hat.id)).not.toBeNull();
    expect(hatStyle(mount.id, NO_HAT)).toBeNull();
  }
});
