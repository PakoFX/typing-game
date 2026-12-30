import { expect, test } from "bun:test";
import { initialRoom, roomReducer } from "../../src/client/state/roomReducer";
import { DEFAULT_SETTINGS, PROTOCOL_VERSION, type ServerMessage } from "../../src/shared/protocol";
import { initialState } from "../../src/shared/typing-rules";

const welcome: Extract<ServerMessage, { t: "welcome" }> = {
  t: "welcome", version: PROTOCOL_VERSION, you: { slot: 2, userId: null },
  roomCode: "SALA02", phase: "lobby", settings: DEFAULT_SETTINGS, players: [],
  round: 0, serverTime: 0, ranked: true, daily: false, watching: false, race: null, lastRound: null,
};
const round = { startAt: 100, text: "🏇a", phraseId: "x", round: 1, totalRounds: 2, lives: 3 };
const typing = { ...initialState({ ...round, mode: "normal" }), index: 1, errors: 2 };
const lastRound = { round: 1, results: [], standings: [], hasNextRound: true, totalRounds: 2 };

test("una sala nueva no hereda chat, fase ni cierre", () => {
  const previous = roomReducer(initialRoom("SALA01"), {
    t: "chat", slot: 0, nickname: "X", color: "red", text: "hola", ts: 1,
  });
  const ended = roomReducer(previous, { ...lastRound, t: "roundEnd" });
  const next = roomReducer(ended, welcome);
  expect(next).toEqual({ ...initialRoom("SALA02"), status: "open", mySlot: 2, ranked: true });
  expect(ended.chat).toHaveLength(1);
});

test("welcome con race restaura época y progreso oficial", () => {
  const room = roomReducer(initialRoom("SALA02"), {
    ...welcome, phase: "running", race: { ...round, epoch: 4, typing },
  });
  expect(room.official?.typing).toEqual(typing);
  expect(room.official?.epoch).toBe(4);
  expect(room.round?.text).toBe("🏇a");
  expect(room.tick.get(2)?.index).toBe(1);
  expect(room.phase).toBe("running");
});

test("welcome con lastRound recupera la pausa y la clasificación final", () => {
  for (const phase of ["intermission", "ended"] as const) {
    const end = { ...lastRound, hasNextRound: phase === "intermission" };
    const room = roomReducer(initialRoom("SALA02"), { ...welcome, phase, lastRound: end });
    expect(room.lastRound).toEqual(end);
    expect(room.phase).toBe(phase);
    expect(room.round).toBeNull();
  }
});

test("countdown y correction actualizan la época sin reiniciar el reloj", () => {
  const room = roomReducer(roomReducer(initialRoom("SALA02"), welcome), {
    ...round, t: "countdown", serverTime: 0, epoch: 1, settings: DEFAULT_SETTINGS,
  });
  const next = roomReducer(room, { t: "correction", epoch: 2, typing });
  expect(next.round).toBe(room.round);
  expect(next.official?.epoch).toBe(2);
  expect(next.official?.typing).toEqual(typing);
  expect(room.tick.get(2)?.index).toBe(0);
  expect(next.tick.get(2)?.index).toBe(1);
});

test("la cuenta para los que faltan empieza con la primera llegada y se borra al cerrar", () => {
  const racing = roomReducer(initialRoom("SALA02"), { ...welcome, phase: "running", race: { ...round, epoch: 4, typing } });
  expect(racing.closesAt).toBeNull();
  const done = { t: "finished", slot: 1, rank: 1, finishMs: 1, wpm: 1 } as const;
  const closing = roomReducer(racing, { ...done, closesAt: 900 });
  expect(closing.closesAt).toBe(900);
  // Un servidor anterior no la manda: no debe borrarla ni romper nada.
  expect(roomReducer(closing, done).closesAt).toBe(900);
  expect(roomReducer(closing, { ...lastRound, t: "roundEnd" }).closesAt).toBeNull();
  expect(roomReducer(initialRoom("SALA02"), { ...welcome, phase: "running", closesAt: 900, race: { ...round, epoch: 4, typing } }).closesAt).toBe(900);
});
