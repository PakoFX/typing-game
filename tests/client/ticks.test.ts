import { expect, test } from "bun:test";
import { initialRoom, roomReducer } from "../../src/client/state/roomReducer";
import { initialState } from "../../src/shared/typing-rules";
import type { Slot } from "../../src/worker/do/room/types";
import { TickDiff, tickView } from "../../src/worker/do/room/views";

const typing = initialState({ text: "hola a todos", mode: "normal", lives: 0 });
const racers = Array.from({ length: 100 }, (_, slot) => ({
  slot, run: { typing: { ...typing }, status: null, points: 0, shield: false },
}) as unknown as Slot);

test("con mucha gente se manda solo lo que cambió, y la página ve lo mismo que con el aviso entero", () => {
  const ticks = new TickDiff();
  let room = { ...initialRoom("ABC123"), round: { text: "hola a todos" } } as ReturnType<typeof initialRoom>;
  const receive = () => {
    const msg = ticks.next(racers);
    room = roomReducer(room, msg);
    const full = tickView(racers);
    expect([...room.tick.values()].sort((a, b) => a.slot - b.slot)).toEqual(full.players);
    return msg;
  };
  expect(receive().players).toHaveLength(100);
  expect(receive()).toMatchObject({ players: [], moved: [] });

  racers[3]!.run!.typing.index = 4;
  racers[7]!.run!.shield = true;
  const msg = receive();
  expect(msg.moved).toEqual([3, 4]);
  expect(msg.players.map((p) => p.slot)).toEqual([7]);

  // Quien entra a media ronda sale completo, y al empezar otra va todo de nuevo.
  racers.push({ ...racers[0]!, slot: 100, run: { ...racers[0]!.run!, typing: { ...typing, index: 1 } } });
  expect(receive().players.map((p) => p.slot)).toEqual([100]);
  ticks.reset();
  expect(receive().moved).toBeUndefined();
});
