import { runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, test } from "vitest";
import { seasonCarryOver } from "../../src/shared/elo";
import { pickGroup, type Waiting } from "../../src/worker/do/matchmaking";
import { ensureSeason, inheritRatings, rolloverSeasons } from "../../src/worker/jobs/seasons";
import { env, one } from "./helpers";

const w = (userId: string, rating: number, since = 0): Waiting => ({ userId, rating, since, seenAt: since });

describe("emparejamiento", () => {
  test("espera a 3, y pasado el límite acepta 2", () => {
    expect(pickGroup([w("a", 1200), w("b", 1200)], 1000)).toBeNull();
    expect(pickGroup([w("a", 1200), w("b", 1200)], 46_000)).toHaveLength(2);
    expect(pickGroup([w("a", 1200)], 999_999)).toBeNull();
  });

  test("quien más espera siempre entra, con los más cercanos a su rating", () => {
    const queue = [w("viejo", 900, 0), ...Array.from({ length: 8 }, (_, i) => w(`p${i}`, 1000 + i * 200, 10 + i))];
    expect(pickGroup(queue, 1000)!.map((x) => x.userId)).toEqual(["viejo", "p0", "p1", "p2", "p3", "p4"]);
  });
});

describe("matchmaker", () => {
  const mm = (name: string) => env.MATCHMAKER.get(env.MATCHMAKER.idFromName(name));

  test("la partida formada vale para todos, solo para ellos y hasta que se libera", async () => {
    const m = mm("a");
    await m.join("u1", 1200, "S");
    await m.join("u2", 1200, "S");
    const third = await m.join("u3", 1200, "S");
    expect(third.status).toBe("matched");
    const code = third.roomCode!;
    expect((await m.status("u1")).roomCode).toBe(code);
    expect((await m.status("u1")).roomCode).toBe(code);
    expect((await m.join("u2", 1200, "S")).roomCode).toBe(code);
    expect((await m.authorize("u1", code))!.roster).toHaveLength(3);
    expect(await m.authorize("u4", code)).toBeNull();
    expect(await m.authorize("u1", "OTRASA")).toBeNull();

    await m.release(code);
    expect((await m.status("u1")).status).toBe("idle");
    expect((await m.join("u1", 1200, "S")).status).toBe("queued");
  });

  test("avisa cuánto falta para que basten 2, y arranca en ese momento", async () => {
    const m = mm("d");
    const inner = <T>(fn: (q: { queue: Waiting[]; alarm(): Promise<void> }, s: DurableObjectState) => T | Promise<T>) =>
      runInDurableObject(m, (instance, state) => fn(instance as never, state));
    expect((await m.join("u1", 1200, "S")).pairInMs).toBe(45_000);
    // u1 ya llevaba 44 s: el contador es el mismo para quien llega después.
    await inner((q) => { q.queue[0]!.since -= 44_000; });
    const second = await m.join("u2", 1200, "S");
    expect(second).toMatchObject({ status: "queued", waiting: 2 });
    expect(second.pairInMs).toBeLessThanOrEqual(1000);
    await inner(async (q, state) => {
      await state.storage.deleteAlarm();
      await q.alarm(); // todavía no: programa la siguiente revisión
      expect(q.queue).toHaveLength(2);
      expect(await state.storage.getAlarm()).toBe(q.queue[0]!.since + 45_000);
      q.queue[0]!.since -= 1000;
      await q.alarm();
    });
    expect(await m.status("u1")).toMatchObject({ status: "matched", pairInMs: null });
    expect((await m.status("u2")).status).toBe("matched");
  });

  test("una partida que nadie abre no atrapa a sus jugadores", async () => {
    const m = mm("c");
    for (const u of ["u1", "u2", "u3"]) await m.join(u, 1200, "S");
    await runInDurableObject(m, (instance) => {
      (instance as unknown as { matches: { at: number }[] }).matches[0]!.at -= 61_000;
    });
    expect((await m.join("u1", 1200, "S")).status).toBe("queued");
  });

  test("quien cierra la pestaña sale solo de la cola", async () => {
    const m = mm("b");
    await m.join("u1", 1200, "S");
    await runInDurableObject(m, async (instance, state) => {
      const inner = instance as unknown as { queue: Waiting[]; alarm(): Promise<void> };
      inner.queue[0]!.seenAt = Date.now() - 60_000;
      await inner.alarm();
      expect(await state.storage.getAlarm()).toBeNull();
    });
    expect((await m.status("u1")).status).toBe("idle");
  });
});

describe("temporadas", () => {
  beforeEach(async () => {
    await env.DB.batch(["season_final_standings", "elo_ratings", "seasons", "users"]
      .map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  });

  async function seed(count: number) {
    await env.DB.prepare("INSERT INTO seasons VALUES ('S1', 'Temporada 1', 0, 1000, 'active', NULL)").run();
    if (count === 0) return;
    const numbers = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)";
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (id, username, username_norm, password_hash, password_salt, kdf_iterations, created_at, last_seen_at)
         ${numbers} SELECT 'u' || i, 'u' || i, 'u' || i, x'00', x'00', 1, 0, 0 FROM n`).bind(count),
      env.DB.prepare(
        `INSERT INTO elo_ratings (season_id, user_id, rating, peak_rating, placements_left, updated_at)
         ${numbers} SELECT 'S1', 'u' || i, 700 + i * 5, 700 + i * 5, 0, 0 FROM n`).bind(count),
    ]);
  }

  test.each([0, 1, 500, 501])("con %i clasificados, todos conservan su Elo y su puesto global", async (count) => {
    await seed(count);
    for (let i = 0; i < 4; i++) await rolloverSeasons(env, 2000);

    expect(await one("SELECT COUNT(*) c FROM seasons WHERE state = 'active'")).toEqual({ c: 1 });
    expect(await one("SELECT state FROM seasons WHERE id = 'S1'")).toEqual({ state: "closed" });
    expect(await one("SELECT COUNT(*) c, COUNT(DISTINCT rank) d FROM season_final_standings"))
      .toEqual({ c: count, d: count });
    expect(await one("SELECT COUNT(*) c FROM elo_ratings WHERE season_id <> 'S1'")).toEqual({ c: count });
    if (count === 0) return;

    expect(await one("SELECT rank FROM season_final_standings WHERE user_id = ?", `u${count}`)).toEqual({ rank: 1 });
    const { results } = await env.DB.prepare(
      `SELECT a.rating AS before, b.rating AS after FROM elo_ratings a
         JOIN elo_ratings b ON b.user_id = a.user_id AND b.season_id <> 'S1' WHERE a.season_id = 'S1'`,
    ).all<{ before: number; after: number }>();
    expect(results.filter((r) => r.after !== seasonCarryOver(r.before))).toEqual([]);
  });

  test("dos cron a la vez no dejan a nadie fuera", async () => {
    await seed(501);
    for (let i = 0; i < 3; i++) await Promise.all([rolloverSeasons(env, 2000), rolloverSeasons(env, 2000)]);
    expect(await one("SELECT COUNT(*) c FROM season_final_standings")).toEqual({ c: 501 });
    expect(await one("SELECT COUNT(*) c FROM elo_ratings WHERE season_id <> 'S1'")).toEqual({ c: 501 });
  });

  test("quien juega antes de su página conserva el Elo heredado", async () => {
    await seed(501);
    await rolloverSeasons(env, 2000); // u1, el último, queda para la segunda tanda
    await inheritRatings(env.DB, ["u1"]);
    expect(await one("SELECT rating, placements_left FROM elo_ratings WHERE user_id = 'u1' AND season_id <> 'S1'"))
      .toEqual({ rating: seasonCarryOver(705), placements_left: 5 });
  });

  test("peticiones simultáneas no crean dos temporadas", async () => {
    const ids = await Promise.all(Array.from({ length: 5 }, () => ensureSeason(env)));
    expect(new Set(ids).size).toBe(1);
  });
});
