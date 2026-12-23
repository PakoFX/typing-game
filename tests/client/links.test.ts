import { expect, test } from "bun:test";
import { ghostUrl, readEntryParams } from "../../src/client/lib/links";

test("el reto conserva el ULID y se puede combinar con una invitación o referido", () => {
  const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("https://juego.test") });
  try {
    const url = ghostUrl(id);
    expect(url).toBe(`https://juego.test/?fantasma=${id}`);
    expect(readEntryParams(new URL(url).search + "&sala=abcdef&de=Ana"))
      .toEqual({ ghostId: id, roomCode: "ABCDEF", referrer: "Ana", watchCode: null, daily: false });
    expect(readEntryParams("?fantasma=incorrecto").ghostId).toBeNull();
  } finally {
    if (original) Object.defineProperty(globalThis, "location", original);
    else Reflect.deleteProperty(globalThis, "location");
  }
});
