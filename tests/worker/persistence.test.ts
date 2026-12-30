import { runInDurableObject } from "cloudflare:test";
import { expect, test, vi } from "vitest";
import { ulid } from "../../src/shared/ids";
import { DEFAULT_SETTINGS } from "../../src/shared/protocol";
import { ghostBatch, matchEndBatch, matchInsert, roundCloseBatch, roundInsert } from "../../src/worker/do/persist";
import { RoomPersistence, type PersistJob } from "../../src/worker/do/room/RoomPersistence";
import { RoomTimers } from "../../src/worker/do/room/RoomTimers";
import { createUser, env, one, roomStub } from "./helpers";

async function fixture() {
  const [a, b] = [await createUser("Ana"), await createUser("Beto")];
  await env.DB.prepare("INSERT OR IGNORE INTO seasons VALUES ('T1', 'T1', 0, 9e15, 'active', NULL)").run();
  const phrase = await one<{ id: string }>("SELECT id FROM phrases LIMIT 1");
  const matchId = ulid();
  const roundId = ulid();
  const now = Date.now();
  const players = [
    { slot: 0, userId: a, nickname: "Ana", avgWpm: 70, device: "phone" as const },
    { slot: 1, userId: b, nickname: "Beto", avgWpm: 50 },
  ];
  const results = players.map((p, i) => ({
    slot: p.slot, nickname: p.nickname, status: "finished" as const, rank: i + 1,
    points: i === 0 ? 25 : 18, finishMs: 1000, wpm: p.avgWpm, accuracy: 1, errors: 0, charsTyped: 10,
  }));
  const standings = players.map((p, i) => ({
    slot: p.slot, nickname: p.nickname, rank: i + 1, totalPoints: 25 - i * 7, rankDelta: 0,
  }));
  const start: PersistJob = {
    kind: "roundStart",
    match: { matchId, roomCode: "AAAAAA", settings: DEFAULT_SETTINGS, seasonId: "T1", playerCount: 2, startedAt: now },
    round: { roundId, matchId, roundNo: 1, phraseId: phrase!.id, startedAt: now },
  };
  const round: PersistJob = { kind: "roundEnd", now, ghosts: [], round: { roundId, charsTotal: 10, results, players } };
  const match: PersistJob = { kind: "matchEnd", match: { matchId, seasonId: "T1", standings, players, now } };
  return { a, b, matchId, start, round, match };
}

test("repetir un cierre no duplica nada", async () => {
  const f = await fixture();
  if (f.start.kind !== "roundStart" || f.round.kind !== "roundEnd" || f.match.kind !== "matchEnd") throw 0;
  await env.DB.batch([matchInsert(env.DB, f.start.match!), roundInsert(env.DB, f.start.round)]);
  for (let i = 0; i < 2; i++) {
    await env.DB.batch(roundCloseBatch(env.DB, f.round.round, f.round.now));
    await env.DB.batch(matchEndBatch(env.DB, f.match.match, new Map()));
  }
  expect(await one("SELECT races, matches, wins, best_wpm FROM user_stats WHERE user_id = ?", f.a))
    .toEqual({ races: 1, matches: 1, wins: 1, best_wpm: 70 });
  expect(await one("SELECT rating, matches_played, placements_left FROM elo_ratings WHERE user_id = ?", f.a))
    .toEqual({ rating: 1232, matches_played: 1, placements_left: 9 });
  expect(await one("SELECT races FROM wpm_board_daily WHERE user_id = ?", f.a)).toEqual({ races: 1 });
  expect(await one("SELECT device, races, wins, podiums, best_wpm, sum_wpm, sum_accuracy FROM device_stats WHERE user_id = ?", f.a))
    .toEqual({ device: "phone", races: 1, wins: 1, podiums: 1, best_wpm: 70, sum_wpm: 70, sum_accuracy: 1 });
  // Sin dispositivo conocido solo suma al total.
  expect(await one("SELECT * FROM device_stats WHERE user_id = ?", f.b)).toBeNull();
});

test("si D1 falla, se reintenta en orden y sobrevive a un reinicio", async () => {
  const f = await fixture();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await runInDurableObject(roomStub("PERSIS"), async (_, state) => {
    const timers = new RoomTimers(state.storage);
    const down = { batch: () => Promise.reject(new Error("caída")) } as unknown as D1Database;
    const first = new RoomPersistence(state.storage, down, timers);
    await first.enqueue(f.start, f.round, f.match);
    // Aunque se reinicie sin haber intentado nada, la alarma lo retoma.
    expect(await state.storage.getAlarm()).not.toBeNull();
    await first.drain();
    expect(first.pending).toBe(true);
    expect(await state.storage.getAlarm()).not.toBeNull();

    const second = new RoomPersistence(state.storage, env.DB, timers);
    await second.load();
    await second.drain(); // una ronda nueva no adelanta el reintento
    expect(second.pending).toBe(true);
    const later = Date.now() + 2_500;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    await second.drain();
    clock.mockRestore();
    expect(second.pending).toBe(false);
  });
  expect(await one("SELECT races, matches FROM user_stats WHERE user_id = ?", f.b)).toEqual({ races: 1, matches: 1 });
});

test("si la temporada cierra justo al escribir, el Elo no se mueve", async () => {
  const f = await fixture();
  await env.DB.prepare("INSERT OR IGNORE INTO seasons VALUES ('CERRANDO', 'C', 0, 1, 'rolling_over', NULL)").run();
  if (f.match.kind !== "matchEnd" || f.start.kind !== "roundStart") throw 0;
  f.match.match.seasonId = "CERRANDO";
  await env.DB.batch([matchInsert(env.DB, { ...f.start.match!, seasonId: "CERRANDO" })]);
  await env.DB.batch(matchEndBatch(env.DB, f.match.match, new Map())); // leyó «activa» antes del cierre
  expect(await one("SELECT * FROM elo_ratings WHERE user_id = ?", f.a)).toBeNull();
  expect(await one("SELECT elo_delta FROM match_results WHERE user_id = ?", f.a)).toEqual({ elo_delta: null });
});

test("un récord del modo solo no desplaza al público", async () => {
  const { a } = await fixture();
  const phrase = await one<{ id: string }>("SELECT id FROM phrases LIMIT 1");
  const ghost = (wpm: number) => ({
    id: ulid(), userId: a, phraseId: phrase!.id, lang: "es", difficulty: "normal", wpm, accuracy: 1, errors: 0,
    run: { charTimes: [100], errors: [], durationMs: 100 },
  });
  await env.DB.batch(ghostBatch(env.DB, ghost(120), 0));
  await env.DB.prepare("INSERT INTO ghosts SELECT 'solo' || id, user_id, phrase_id, lang, difficulty, 150, 1, 0, 100, 1, data, byte_len, 1, 'private', 0 FROM ghosts WHERE user_id = ?").bind(a).run();
  await env.DB.batch(ghostBatch(env.DB, ghost(130), 0));
  const { results } = await env.DB.prepare("SELECT wpm FROM ghosts WHERE user_id = ? AND is_pb = 1 ORDER BY wpm").bind(a).all();
  expect(results).toEqual([{ wpm: 130 }, { wpm: 150 }]);
});

test("una partida que acaba con la temporada cerrada no mueve Elo", async () => {
  const f = await fixture();
  await env.DB.prepare("INSERT INTO seasons VALUES ('VIEJA', 'V', 0, 1, 'closed', NULL)").run();
  if (f.match.kind !== "matchEnd" || f.start.kind !== "roundStart") throw 0;
  f.match.match.seasonId = "VIEJA";
  f.start.match!.seasonId = "VIEJA";
  await runInDurableObject(roomStub("CERRAD"), async (_, state) => {
    const p = new RoomPersistence(state.storage, env.DB, new RoomTimers(state.storage));
    await p.enqueue(f.start, f.match);
    await p.drain();
  });
  expect(await one("SELECT * FROM elo_ratings WHERE user_id = ?", f.a)).toBeNull();
  expect(await one("SELECT elo_delta FROM match_results WHERE user_id = ?", f.a)).toEqual({ elo_delta: null });
});

test("quien borró su cuenta no reaparece al escribir una partida pendiente", async () => {
  const f = await fixture();
  await env.DB.prepare("UPDATE users SET deleted_at = 1 WHERE id = ?").bind(f.a).run();
  await runInDurableObject(roomStub("BORRAD"), async (_, state) => {
    const p = new RoomPersistence(state.storage, env.DB, new RoomTimers(state.storage));
    await p.enqueue(f.start, f.round, f.match);
    await p.drain();
    expect(p.pending).toBe(false);
  });
  for (const table of ["user_stats", "wpm_board_daily", "ghosts", "elo_ratings", "round_results", "match_results"]) {
    expect(await one(`SELECT * FROM ${table} WHERE user_id = ?`, f.a)).toBeNull();
  }
  if (f.match.kind !== "matchEnd") throw 0;
  expect(await one("SELECT COUNT(*) c FROM match_results WHERE match_id = ? AND nickname = 'Cuenta borrada'", f.match.match.matchId))
    .toEqual({ c: 1 });
  expect(await one("SELECT races FROM user_stats WHERE user_id = ?", f.b)).toEqual({ races: 1 });
});
