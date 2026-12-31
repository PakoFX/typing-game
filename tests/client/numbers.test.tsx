import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Track } from "../../src/client/components/Track";
import { SILK_COLORS } from "../../src/shared/constants";
import type { PlayerView } from "../../src/shared/protocol";

test("los dorsales van seguidos aunque falten lugares", () => {
  const players = [0, 1, 4, 5].map((slot) => ({
    slot, nickname: `J${slot}`, color: SILK_COLORS[slot]!.hex, mount: "perro", hat: "ninguno", connected: true,
  }) as PlayerView);
  const html = renderToStaticMarkup(<Track players={players} tick={new Map()} textLength={10} mySlot={0} maxLives={0} power={null} />);
  expect([...html.matchAll(/class="saddle"[^>]*>(\d)</g)].map((m) => m[1])).toEqual(["1", "2", "3", "4"]);
});

test("ningún color se repite", () => {
  expect(new Set(SILK_COLORS.map((c) => c.hex)).size).toBe(10);
});
