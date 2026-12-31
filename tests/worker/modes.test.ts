import { beforeEach, describe, expect, test } from "vitest";
import { roomCode } from "../../src/shared/ids";
import { BOT_ACCURACY, POWER_COST, type BotLevel } from "../../src/shared/protocol";
import { computeAccuracy } from "../../src/shared/wpm";
import { dailyPhrase, mexicoDay } from "../../src/worker/lib/daily";
import { planMistakes, planRun } from "../../src/worker/do/room/bots";
import { MAX_PLAYERS } from "../../src/shared/constants";
import { CATEGORIES } from "../../src/shared/phrase-key";
import { pickPhrase } from "../../src/worker/do/room/phrases";
import { createUser, env, inside, join, one, openGate, ORIGIN, tryJoin, until, worker } from "./helpers";

let code: string;
beforeEach(() => { code = roomCode(); });

describe("bots", () => {
  test("el plan respeta la velocidad del nivel y nunca retrocede", () => {
    const text = "palabra ".repeat(25);
    for (const [level, wpm] of [["facil", 25], ["leyenda", 110]] as const) {
      const plan = planRun(text, level);
      expect(plan).toHaveLength(text.length);
      expect(plan.every((at, i) => i === 0 || at >= plan[i - 1]!)).toBe(true);
      const real = text.length / 5 / (plan.at(-1)! / 60_000);
      expect(Math.abs(real - wpm) / wpm).toBeLessThan(0.13);
    }
  });

  test("se equivocan según su nivel, sin cambiar su velocidad ni quedar fuera", () => {
    const text = "palabra ".repeat(25);
    for (const [level, expected] of Object.entries(BOT_ACCURACY)) {
      let sum = 0;
      for (let i = 0; i < 200; i++) {
        sum += computeAccuracy(text.length, planMistakes({ text, mode: "normal", lives: 0 }, level as BotLevel).length);
      }
      expect(Math.abs(sum / 200 - expected)).toBeLessThan(0.02);
    }
    for (let i = 0; i < 50; i++) {
      expect(planMistakes({ text, mode: "sudden_death", lives: 0 }, "facil")).toEqual([]);
      expect(planMistakes({ text, mode: "vidas", lives: 3 }, "facil").length).toBeLessThanOrEqual(2);
    }
    const plan = planRun(text, "facil", planMistakes({ text, mode: "normal", lives: 0 }, "facil"));
    expect(Math.abs(text.length / 5 / (plan.at(-1)! / 60_000) - 25) / 25).toBeLessThan(0.13);
  });

  test("las vidas se eligen, y en 0 las pone la dificultad", async () => {
    const ana = await join(code, "Ana");
    for (const [lives, kept] of [[7, 7], [99, 10], [-3, 0], ["x", 0]]) {
      const from = ana.inbox.length;
      ana.send({ t: "settings", settings: { mode: "vidas", difficulty: "facil", lives } });
      expect((await ana.wait("settings", from)).settings.lives).toBe(kept);
    }
    ana.send({ t: "settings", settings: { lives: 7 } });
    ana.send({ t: "start" });
    expect((await ana.wait("countdown")).lives).toBe(7);
  });

  test("todos ven con qué juega cada quien, y cambia al volver desde otro equipo", async () => {
    const ana = await join(code, "Ana", { device: "pc" });
    await join(code, "Beto", { device: "phone" });
    await join(code, "Carla", { device: "nevera" });
    const devices = () => ana.last("players")?.players.map((p) => p.device).join();
    await until(() => devices() === "pc,phone,", "dispositivos");
    await join(code, "Beto", { device: "pc" });
    await until(() => devices() === "pc,pc,", "cambio de equipo");
  });

  test("sus errores bajan la precisión y las vidas que se ven", async () => {
    const ana = await join(code, "Ana");
    ana.send({ t: "settings", settings: { mode: "vidas", difficulty: "normal" } });
    ana.send({ t: "addBot", level: "leyenda" });
    ana.send({ t: "start" });
    const { text, epoch } = await ana.wait("countdown");
    await openGate(code, 1_000);
    await inside(code, (r) => { r.slots[1]!.mistakes = [0, 3]; r.room.roundStartAt! -= 200_000; });
    ana.type(text, epoch);
    const bot = (await ana.wait("roundEnd")).results.find((r) => r.slot === 1)!;
    expect(bot).toMatchObject({ status: "finished", errors: 2 });
    expect(bot.accuracy).toBeLessThan(1);
    expect(await inside(code, (r) => r.slots[1]!.run!.typing.lives)).toBe(1);
  });

  test("solo el dueño los agrega; ceden su lugar a una persona", async () => {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    beto.send({ t: "addBot", level: "normal" });
    for (let i = 0; i < MAX_PLAYERS; i++) ana.send({ t: "addBot", level: "normal" });
    await until(() => ana.last("players")?.players.length === MAX_PLAYERS, "sala llena");
    expect(ana.last("players")!.players.filter((p) => p.isBot)).toHaveLength(MAX_PLAYERS - 2);

    await join(code, "Caro");
    const names = ana.last("players")!.players;
    expect(names).toHaveLength(MAX_PLAYERS);
    expect(names.some((p) => p.nickname === "Caro")).toBe(true);
  });

  test("corren solos, y al llegar la persona no hay que esperarlos", async () => {
    const ana = await join(code, "Ana");
    ana.send({ t: "addBot", level: "facil" });
    ana.send({ t: "addBot", level: "leyenda" });
    ana.send({ t: "start" });
    const cd = await ana.wait("countdown");
    await openGate(code, 3_000);
    await until(() => (ana.last("tick")?.players[2]?.index ?? 0) > 5, "avance del bot");
    ana.type(cd.text, cd.epoch);
    const end = await ana.wait("roundEnd");
    expect(end.results).toHaveLength(3);
    expect(end.results.every((r) => r.status === "finished" && r.wpm > 0)).toBe(true);
    expect(end.results.at(-1)!.slot).toBe(1);
  });

  test("ganarles no cuenta como victoria", async () => {
    const id = await createUser("Ana");
    const ana = await join(code, "Ana", { user: id });
    ana.send({ t: "settings", settings: { totalRounds: 1 } });
    ana.send({ t: "addBot", level: "facil" });
    ana.send({ t: "start" });
    const cd = await ana.wait("countdown");
    await openGate(code, 10_000);
    ana.type(cd.text, cd.epoch);
    await ana.wait("roundEnd");
    await inside(code, (r) => r.persistence.drain());
    expect(await one("SELECT races, matches, wins FROM user_stats WHERE user_id = ?", id))
      .toEqual({ races: 1, matches: 0, wins: 0 });
  });

  test("si las personas se van, la ronda termina y nadie bot queda al mando", async () => {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    ana.send({ t: "addBot", level: "facil" });
    ana.send({ t: "start" });
    await ana.wait("countdown");
    await openGate(code, 1000);
    ana.send({ t: "leave" });
    await until(() => beto.last("players")?.players.find((p) => p.nickname === "Beto")?.isOwner, "relevo");
    beto.send({ t: "leave" });
    await until(() => beto.closed, "salida");
    expect(await inside(code, (r) => r.room.phase)).toBe("intermission");
    expect(await inside(code, (r) => r.slots.find((s) => s.bot)!.isOwner)).toBe(false);
  });
});

describe("revancha", () => {
  async function finished() {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    ana.send({ t: "settings", settings: { totalRounds: 1 } });
    ana.send({ t: "start" });
    await ana.wait("countdown");
    await openGate(code);
    ana.send({ t: "rematch" }); // a media carrera no valen
    beto.send({ t: "toLobby" });
    for (const p of [ana, beto]) {
      p.send({ t: "ping", n: 1, tc: 0 }); // su respuesta confirma que ya se atendió lo anterior
      await p.wait("pong");
    }
    expect(await inside(code, (r) => r.room.phase)).toBe("running");
    await inside(code, (r) => r.onTimer("hardCap"));
    await beto.wait("roundEnd");
    return { ana, beto };
  }

  test("empieza otra partida desde cero con la misma gente", async () => {
    const { ana, beto } = await finished();
    const first = await inside(code, (r) => r.room.matchId);

    beto.send({ t: "rematch" }); // no es el dueño
    const seen = beto.inbox.length;
    ana.send({ t: "rematch" });
    expect(await beto.wait("welcome", seen)).toMatchObject({ phase: "lobby", round: 0, lastRound: null });
    expect((await beto.wait("countdown", seen)).round).toBe(1);
    expect(await inside(code, (r) => r.room.matchId)).not.toBe(first);
  });

  test("cualquier jugador lleva a todos a la sala, sin empezar otra", async () => {
    const { ana, beto } = await finished();
    const [seenAna, seenBeto] = [ana.inbox.length, beto.inbox.length];
    beto.send({ t: "toLobby" });
    const lobby = { phase: "lobby", round: 0, lastRound: null, settings: { totalRounds: 1 } };
    expect((await ana.wait("welcome", seenAna)).players).toHaveLength(2);
    expect(ana.last("welcome")).toMatchObject(lobby);
    expect(await beto.wait("welcome", seenBeto)).toMatchObject(lobby);
    expect(await inside(code, (r) => r.room.phase)).toBe("lobby");
    ana.send({ t: "start" });
    expect((await beto.wait("countdown", seenBeto)).round).toBe(1);
  });
});

describe("categorías", () => {
  test("todas tienen frases en los dos idiomas y en cada dificultad", async () => {
    const { results } = await env.DB.prepare(
      "SELECT lang, topic, difficulty, COUNT(*) AS n FROM phrases WHERE active = 1 GROUP BY 1, 2, 3",
    ).all<{ topic: string; n: number }>();
    expect(results).toHaveLength(CATEGORIES.length * 2 * 3);
    expect(new Set(results.map((r) => r.topic))).toEqual(new Set(CATEGORIES));
    expect(Math.min(...results.map((r) => r.n))).toBeGreaterThanOrEqual(8);
  });

  test("la mezcla saca frases de varios temas", async () => {
    const topics = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const phrase = await pickPhrase(env.DB, { lang: "es", category: "mezcla", difficulty: "facil" });
      topics.add((await one<{ topic: string }>("SELECT topic FROM phrases WHERE id = ?", phrase!.id))!.topic);
    }
    expect(topics.size).toBeGreaterThan(5);
  });
});

describe("frases sin repetir", () => {
  const settings = { lang: "es", category: "tecnologia", difficulty: "normal" } as const;

  test("salen todas antes de repetir, y luego vuelve la más antigua", async () => {
    const { n } = (await one<{ n: number }>(
      "SELECT COUNT(*) AS n FROM phrases WHERE lang = 'es' AND topic = 'tecnologia' AND difficulty = 'normal' AND active = 1",
    ))!;
    const recent: string[] = [];
    for (let i = 0; i < n * 2; i++) recent.push((await pickPhrase(env.DB, settings, recent))!.id);
    expect(new Set(recent.slice(0, n)).size).toBe(n);
    expect(recent.slice(n)).toEqual(recent.slice(0, n));
  });

  test("la sala las recuerda entre rondas y en la revancha", async () => {
    const ana = await join(code, "Ana");
    ana.send({ t: "settings", settings: { ...settings, totalRounds: 1 } });
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const from = ana.inbox.length;
      ana.send({ t: i === 0 ? "start" : "rematch" });
      seen.push((await ana.wait("countdown", from)).phraseId);
      await openGate(code);
      await inside(code, (r) => r.onTimer("hardCap"));
      await ana.wait("roundEnd", from);
    }
    expect(new Set(seen).size).toBe(3);
  });

  test("una cuenta no repite en otra sala lo que ya corrió", async () => {
    const id = await createUser("Lectora");
    // Solo dos frases disponibles: por azar, repetir sería lo normal.
    await env.DB.prepare(`UPDATE phrases SET active = 0 WHERE lang = 'en' AND topic = 'ciencia' AND difficulty = 'facil'
      AND id NOT IN (SELECT id FROM phrases WHERE lang = 'en' AND topic = 'ciencia' AND difficulty = 'facil' LIMIT 2)`).run();
    const seen: string[] = [];
    for (const room of [`${code.slice(0, 5)}X`, `${code.slice(0, 5)}Y`, `${code.slice(0, 5)}Z`]) {
      const ana = await join(room, "Ana", { user: id });
      ana.send({ t: "settings", settings: { lang: "en", category: "ciencia", difficulty: "facil", totalRounds: 1 } });
      ana.send({ t: "start" });
      seen.push((await ana.wait("countdown")).phraseId);
      await openGate(room);
      await inside(room, (r) => r.onTimer("hardCap"));
      await ana.wait("roundEnd");
      await until(async () => !!await one("SELECT 1 FROM round_results r JOIN match_rounds m ON m.id = r.round_id WHERE r.user_id = ? AND m.phrase_id = ?", id, seen.at(-1)!), "guardada");
    }
    await env.DB.prepare("UPDATE phrases SET active = 1").run();
    expect(seen[1]).not.toBe(seen[0]);
    expect(seen[2]).toBe(seen[0]);
  });
});

describe("espectadores", () => {
  test("ven todo, no ocupan lugar y no pueden actuar", async () => {
    const ana = await join(code, "Ana");
    const eva = await join(code, "Eva", { watch: true });
    expect(eva.last("welcome")).toMatchObject({ watching: true, you: { slot: -1 } });
    expect(ana.last("players")!.players).toHaveLength(1);
    eva.send({ t: "start" });
    eva.send({ t: "chat", text: "hola" });
    ana.send({ t: "start" });
    const cd = await eva.wait("countdown");
    await openGate(code);
    ana.type(cd.text.slice(0, 4), ana.last("countdown")!.epoch);
    await until(() => eva.last("tick")?.players[0]?.index === 4, "avance visto");
    expect(ana.last("chat")).toBeUndefined();

    const late = await join(code, "Leo", { watch: true });
    expect(late.last("welcome")!.race!.text).toBe(cd.text);
    eva.ws.close();
    await until(() => eva.closed, "cierre");
    expect(ana.last("players")!.players[0]!.connected).toBe(true);
  });

  test("no se mira una sala que no existe, ni ranked, ni el reto", async () => {
    expect((await tryJoin(code, "Eva", { watch: true })).status).toBe(404);
    await join(code, "Ana", { daily: true });
    expect((await tryJoin(code, "Eva", { watch: true })).status).toBe(403);
  });
});

describe("poderes", () => {
  async function race(powers: boolean) {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    ana.send({ t: "settings", settings: { powers } });
    ana.send({ t: "start" });
    const a = await ana.wait("countdown");
    const b = await beto.wait("countdown");
    await openGate(code);
    const words = a.text.split(" ").slice(0, POWER_COST.mud).join(" ") + " ";
    ana.type(words, a.epoch);
    await until(() => ana.last("tick")?.players[0]?.index === words.length, "racha");
    return { ana, beto, a, b };
  }

  test("la racha da un poder; el lodo frena sin quitar avance y se gasta", async () => {
    const { ana, beto, b } = await race(true);
    expect(ana.last("tick")!.players[0]!.charge).toBe(true);
    beto.type(b.text.slice(0, 3), b.epoch);
    await until(() => ana.last("tick")?.players[1]?.index === 3, "avance de Beto");

    ana.send({ t: "power", kind: "mud" });
    const fix = await beto.wait("correction");
    expect(fix.typing).toMatchObject({ index: 3, state: "tripped" });
    expect(beto.last("power")).toMatchObject({ from: 0, to: 1, blocked: false });
    ana.send({ t: "power", kind: "mud" });
    await new Promise((r) => setTimeout(r, 120));
    expect(ana.inbox.filter((m) => m.t === "power")).toHaveLength(1);

    // Pasado el lodo sigue donde iba.
    await inside(code, (r) => { r.room.roundStartAt! -= 5000; });
    beto.newEpoch();
    beto.type(b.text.slice(3, 4), fix.epoch, 63_000); // en cada época el primer tiempo es absoluto
    beto.type(b.text.slice(4, 6), fix.epoch);
    await until(() => ana.last("tick")?.players[1]?.index === 6, "Beto sigue");
  });

  test("el escudo detiene un lodo", async () => {
    const { ana, beto } = await race(true);
    await inside(code, (r) => { r.slots[1]!.run!.shield = true; });
    ana.send({ t: "power", kind: "mud" });
    expect((await beto.wait("power")).blocked).toBe(true);
    expect(beto.last("correction")).toBeUndefined();
    expect(await inside(code, (r) => r.slots[1]!.run!.shield)).toBe(false);
  });

  test("siete puntos dan lodo para todos: frena 2.5 s, respeta el escudo y deja el marcador en cero", async () => {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    const caro = await join(code, "Caro");
    ana.send({ t: "settings", settings: { powers: true, difficulty: "dificil" } });
    ana.send({ t: "addBot", level: "facil" });
    ana.send({ t: "start" });
    const { text, epoch } = await ana.wait("countdown");
    await openGate(code, 20_000);
    const upTo = (n: number) => text.split(" ").slice(0, n).join(" ") + " ";
    ana.type(upTo(6), epoch);
    await until(() => ana.last("tick")?.players[0]?.points === 6, "seis puntos");
    ana.send({ t: "power", kind: "storm" }); // con seis todavía no
    ana.type(upTo(7).slice(upTo(6).length), epoch);
    await until(() => ana.last("tick")?.players[0]?.points === 7, "siete puntos");
    expect(ana.last("power")).toBeUndefined();

    const botPlan = await inside(code, (r) => { r.slots[2]!.run!.shield = true; return r.slots[3]!.plan.at(-1)!; });
    ana.send({ t: "power", kind: "storm" });
    const fix = await beto.wait("correction");
    expect(fix.typing.state).toBe("tripped");
    const { hits, from } = await caro.wait("power");
    expect({ from, hits }).toEqual({ from: 0, hits: [{ slot: 1, blocked: false }, { slot: 2, blocked: true }, { slot: 3, blocked: false }] });
    expect(caro.last("correction")).toBeUndefined();
    const after = await inside(code, (r) => ({
      stop: r.slots[1]!.run!.typing.trippedUntil! - (Date.now() - r.room.roundStartAt!), bot: r.slots[3]!.plan.at(-1)!, left: r.slots[0]!.run!.points,
    }));
    expect(after.stop).toBeGreaterThan(2_000);
    expect(after.stop).toBeLessThanOrEqual(2_500);
    expect(after.bot - botPlan).toBe(2_500);
    expect(after.left).toBe(0);
  });

  test("los puntos se juntan hasta siete, cada poder gasta los suyos y un error no los quita", async () => {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    ana.send({ t: "settings", settings: { powers: true, difficulty: "dificil" } });
    ana.send({ t: "start" });
    const { text, epoch } = await ana.wait("countdown");
    await openGate(code, 60_000);
    const words = text.split(" ").map((w) => w + " ");
    const points = () => ana.last("tick")?.players[0]?.points;
    ana.type(words.slice(0, 9).join(""), epoch);
    await until(() => points() === 7, "tope de siete");
    ana.send({ t: "power", kind: "mud" });
    await beto.wait("power");
    await until(() => points() === 3, "quedan tres");
    ana.send({ t: "power", kind: "shield" }); // no alcanza
    ana.type(words[9]!, epoch);
    await until(() => points() === 4, "sigue juntando");
    ana.send({ t: "power", kind: "shield" });
    await until(() => points() === 0, "en cero");
    ana.type("§", epoch); // un error
    ana.type(words[10]!, epoch);
    ana.type(words[11]!, epoch);
    await until(() => points() === 1, "la del error no cuenta, la siguiente sí");
  });

  test("el lodo no se gasta en quien ya no está", async () => {
    const { ana, beto } = await race(true);
    beto.ws.close();
    await until(() => ana.last("players")?.players[1]?.connected === false, "desconexión");
    ana.send({ t: "power", kind: "mud" });
    await new Promise((r) => setTimeout(r, 80));
    expect(ana.last("power")).toBeUndefined();
    expect(await inside(code, (r) => r.slots[0]!.run!.points)).toBe(4);
  });

  test.each([[true, 9000], [false, 3500]])("con poderes=%s la primera salida espera %i ms; la segunda, lo normal", async (powers, wait) => {
    const { ana } = await race(powers);
    const first = ana.last("countdown")!;
    expect(first.startAt - first.serverTime).toBeGreaterThan(wait - 500);
    expect(first.startAt - first.serverTime).toBeLessThanOrEqual(wait);
    await inside(code, (r) => r.onTimer("hardCap"));
    await ana.wait("roundEnd");
    const seen = ana.inbox.length;
    ana.send({ t: "start" });
    const second = await ana.wait("countdown", seen);
    expect(second.startAt - second.serverTime).toBeLessThanOrEqual(3500);
  });

  test("con los poderes apagados no hacen nada", async () => {
    const { ana } = await race(false);
    ana.send({ t: "power", kind: "mud" });
    await new Promise((r) => setTimeout(r, 80));
    expect(ana.last("power")).toBeUndefined();
  });
});

describe("reto del día", () => {
  test("la misma frase todo el día, sin repetir la de ayer", async () => {
    const [a, b] = await Promise.all([dailyPhrase(env.DB, "2030-01-01"), dailyPhrase(env.DB, "2030-01-01")]);
    expect(a).toEqual(b);
    expect((await dailyPhrase(env.DB, "2030-01-02"))!.id).not.toBe(a!.id);
    expect(mexicoDay(Date.parse("2026-12-23T05:59:00Z"))).toBe("2026-12-22");
    expect(mexicoDay(Date.parse("2026-12-23T06:00:00Z"))).toBe("2026-12-23");
  });

  test("empieza solo, guarda el mejor intento y cuenta todos", async () => {
    const id = await createUser("Ana");
    const ana = await join(code, "Ana", { user: id, daily: true });
    expect((await tryJoin(code, "Beto", { daily: true })).status).toBe(409);
    ana.send({ t: "settings", settings: { totalRounds: 5 } });

    const times: number[] = [];
    for (const elapsed of [30_000, 15_000, 40_000]) {
      const seen = ana.inbox.length;
      if (times.length > 0) ana.send({ t: "rematch" });
      const cd = await ana.wait("countdown", times.length > 0 ? seen : 0);
      await openGate(code, elapsed);
      ana.newEpoch();
      ana.type(cd.text, cd.epoch);
      const end = await ana.wait("roundEnd", seen);
      expect(end.hasNextRound).toBe(false);
      times.push(end.results[0]!.finishMs!);
      await inside(code, (r) => r.persistence.drain());
    }
    expect(await one("SELECT finish_ms, attempts FROM daily_results WHERE user_id = ?", id))
      .toEqual({ finish_ms: times[1], attempts: 3 });
    const board = await (await worker.fetch(`${ORIGIN}/api/daily`)).json();
    expect(board).toMatchObject({ day: mexicoDay(), rows: [{ username: "Ana", attempts: 3 }], mine: null });
    expect(JSON.stringify(board)).not.toContain(ana.last("countdown")!.text);
  });
});

test("las carreras en sala también suman a las teclas difíciles, una sola vez", async () => {
  const id = await createUser("Ana");
  const ana = await join(code, "Ana", { user: id, daily: true });
  const cd = await ana.wait("countdown");
  await openGate(code, 30_000);
  ana.type("9" + cd.text, cd.epoch);
  await ana.wait("roundEnd");
  await inside(code, (r) => r.persistence.drain());
  const total = await one("SELECT SUM(hits) AS hits, SUM(misses) AS misses FROM key_stats WHERE user_id = ?", id);
  expect(total).toEqual({ hits: [...cd.text].filter((c) => c !== " ").length, misses: 1 });
});

test("el establo solo deja ponerse lo ganado, y se ve en la sala", async () => {
  const post = (path: string, body: unknown, cookie = "") => worker.fetch(`${ORIGIN}${path}`, {
    method: "POST", headers: { origin: ORIGIN, cookie }, body: JSON.stringify(body),
  });
  const res = await post("/api/auth/register", { username: "Establera", password: "clave-de-prueba-larga" });
  const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  const { user } = await res.json() as { user: { id: string } };
  expect((await post("/api/stable", { mount: "tortuga" })).status).toBe(401);
  expect((await post("/api/stable", { mount: "tortuga" }, cookie)).status).toBe(403);
  expect((await post("/api/stable", { mount: "dragón" }, cookie)).status).toBe(400);
  await env.DB.prepare("INSERT INTO user_stats (user_id, races, updated_at) VALUES (?, 6, 0)").bind(user.id).run();
  expect((await post("/api/stable", { mount: "tortuga" }, cookie)).status).toBe(200);
  expect((await post("/api/stable", { hat: "gorra" }, cookie)).status).toBe(200);

  const ws = (await worker.fetch(`${ORIGIN}/ws/room?room=${code}&create=1`, {
    headers: { upgrade: "websocket", origin: ORIGIN, cookie },
  })).webSocket!;
  const first = new Promise<string>((ok) => ws.addEventListener("message", (e) => ok(String(e.data)), { once: true }));
  ws.accept();
  expect(JSON.parse(await first).players[0]).toMatchObject({ mount: "tortuga", hat: "gorra" });

  // Y ya dentro, el cambio le llega a los demás sin volver a entrar.
  const beto = await join(code, "Beto");
  expect((await post("/api/stable", { mount: "caballo", room: code }, cookie)).status).toBe(200);
  await until(() => beto.last("players")?.players[0]?.mount === "caballo", "cambio de montura");
  expect((await post("/api/stable", { mount: "unicornio", room: code }, cookie)).status).toBe(403);
  expect((await post("/api/stable", { hat: "ninguno", room: "ZZZZZZ" }, cookie)).status).toBe(200); // otra sala: solo se guarda
  expect(await inside(code, (r) => r.slots.map((x) => [x.mount, x.hat]))).toEqual([["caballo", "gorra"], ["caballo", "ninguno"]]);
  ws.close();
});

test("teñir la montura se ve en la sala y solo se cambia antes de empezar", async () => {
  const ana = await join(code, "Ana");
  const beto = await join(code, "Beto");
  expect(beto.last("welcome")!.players[0]!.tint).toBe(false);
  ana.send({ t: "setTint", on: true });
  await until(() => beto.last("players")?.players[0]?.tint === true, "tinte");
  ana.send({ t: "start" });
  await beto.wait("countdown");
  ana.send({ t: "setTint", on: false });
  await new Promise((r) => setTimeout(r, 80));
  expect(await inside(code, (r) => r.slots.map((s) => s.tint))).toEqual([true, false]);
});

test("una sala guardada por la versión anterior sigue abriendo", async () => {
  await join(code, "Ana");
  await inside(code, async (r, state) => {
    const { daily: _d, ...room } = r.room;
    const slots = r.slots.map(({ bot: _b, plan: _p, mount: _m, hat: _h, tint: _t, ...s }) => s);
    await state.storage.put("state", { room, slots });
  });
  const { evictDurableObject } = await import("cloudflare:test");
  const { roomStub } = await import("./helpers");
  await evictDurableObject(roomStub(code));
  const again = await join(code, "Ana");
  expect(again.last("welcome")).toMatchObject({ daily: false, players: [{ nickname: "Ana", isBot: false, mount: "caballo", isOwner: true }] });
});

describe("correcciones de la revisión", () => {
  test("volver a media carrera recibe de inmediato los poderes que tenía", async () => {
    const ana = await join(code, "Ana");
    await join(code, "Beto");
    ana.send({ t: "settings", settings: { powers: true } });
    ana.send({ t: "start" });
    await ana.wait("countdown");
    await openGate(code);
    await inside(code, (r) => { r.slots[0]!.run!.points = 4; });
    const back = await join(code, "Ana");
    await until(() => back.last("tick")?.players[0]?.charge, "poder al volver");
  });

  test("con el límite vencido nadie llega, aunque la alarma se retrase", async () => {
    const ana = await join(code, "Ana");
    ana.send({ t: "settings", settings: { timeLimitSeconds: 30 } });
    ana.send({ t: "addBot", level: "facil" });
    ana.send({ t: "start" });
    const cd = await ana.wait("countdown");
    await inside(code, (r) => { r.slots[1]!.plan = r.slots[1]!.plan.map((_, i, all) => 31_000 * (i + 1) / all.length); });
    await openGate(code, 40_000);
    ana.type(cd.text, cd.epoch);
    const end = await ana.wait("roundEnd");
    expect(end.results.map((r) => r.status)).not.toContain("finished");
  });

  test("un bot enlodado se levanta y se le puede volver a frenar", async () => {
    const ana = await join(code, "Ana");
    ana.send({ t: "settings", settings: { powers: true } });
    ana.send({ t: "addBot", level: "facil" });
    ana.send({ t: "start" });
    await ana.wait("countdown");
    await openGate(code, 1_000);
    for (let i = 0; i < 2; i++) {
      const seen = ana.inbox.length;
      await inside(code, (r) => { r.slots[0]!.run!.points = 4; r.room.roundStartAt! -= 2_000; });
      ana.send({ t: "power", kind: "mud" });
      expect(await ana.wait("power", seen)).toMatchObject({ to: 1, blocked: false });
    }
    await inside(code, (r) => { r.room.roundStartAt! -= 2_000; });
    await until(() => ana.last("tick")?.players[1]?.state === "normal", "bot de pie");
  });

  test("el reto usa la dificultad de su frase y nunca se queda sin frase", async () => {
    await env.DB.prepare("DELETE FROM daily_challenges").run();
    await env.DB.prepare("UPDATE phrases SET active = 0 WHERE lang = 'es' AND id NOT IN (SELECT id FROM phrases WHERE lang = 'es' LIMIT 2)").run();
    const days = ["2031-01-01", "2031-01-02", "2031-01-03", "2031-01-04"];
    const ids = [];
    for (const day of days) ids.push((await dailyPhrase(env.DB, day))!.id);
    expect(ids[0]).not.toBe(ids[1]);
    expect(ids.slice(2)).toEqual(ids.slice(0, 2));
    await env.DB.prepare("UPDATE phrases SET active = 1").run();

    const ana = await join(code, "Ana", { daily: true });
    const cd = await ana.wait("countdown");
    const phrase = await one("SELECT topic AS category, difficulty FROM phrases WHERE id = ?", cd.phraseId);
    expect(cd.settings).toMatchObject(phrase!);
  });
});
