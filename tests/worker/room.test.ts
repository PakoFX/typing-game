import { evictDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, test } from "vitest";
import { roomCode } from "../../src/shared/ids";
import { CLOSE_REPLACED } from "../../src/shared/protocol";
import { createUser, env, inside, join, one, openGate, roomStub, tryJoin, until } from "./helpers";

let code: string;
beforeEach(() => { code = roomCode(); });

async function start(...names: string[]) {
  const players = [];
  for (const name of names) players.push(await join(code, name));
  players[0]!.send({ t: "start" });
  const cds = [];
  for (const p of players) cds.push(await p.wait("countdown"));
  return { players, cds, text: cds[0]!.text };
}

describe("tecleo", () => {
  test("un frame válido avanza y no genera corrección", async () => {
    const { players: [ana], cds, text } = await start("Ana", "Beto");
    await openGate(code);
    ana!.type(text.slice(0, 5), cds[0]!.epoch);
    await until(() => ana!.last("tick")?.players[0]?.index === 5, "avance");
    expect(ana!.last("correction")).toBeUndefined();
  });

  test("si la alarma de salida se retrasa, teclear abre la ronda", async () => {
    const { players: [ana], cds, text } = await start("Ana", "Beto");
    await inside(code, (r) => { r.room.roundStartAt = Date.now() - 1000; });
    ana!.type(text.slice(0, 3), cds[0]!.epoch);
    await until(() => ana!.last("tick")?.players[0]?.index === 3, "avance");
  });

  test("teclear antes de la salida se corrige, y después se puede seguir", async () => {
    const { players: [ana], cds, text } = await start("Ana", "Beto");
    ana!.type(text.slice(0, 2), cds[0]!.epoch);
    const fix = await ana!.wait("correction");
    expect(fix.typing.index).toBe(0);
    expect(fix.epoch).toBeGreaterThan(cds[0]!.epoch);

    await openGate(code);
    ana!.newEpoch();
    ana!.type(text.slice(0, 4), fix.epoch);
    await until(() => ana!.last("tick")?.players[0]?.index === 4, "avance tras corregir");
  });

  test("ir más rápido que el techo físico se corrige con el estado oficial", async () => {
    const { players: [ana], cds, text } = await start("Ana", "Beto");
    await openGate(code, 100);
    ana!.type(text.slice(0, 40), cds[0]!.epoch);
    const fix = await ana!.wait("correction");
    expect(fix.typing.index).toBeGreaterThanOrEqual(4);
    expect(fix.typing.index).toBeLessThan(40);
  });

  test("un hueco en la numeración se detecta; lo que iba en vuelo se ignora", async () => {
    const { players: [ana], cds, text } = await start("Ana", "Beto");
    await openGate(code);
    const { epoch } = cds[0]!;
    const key = (n: number, c: string) => ana!.send({ t: "keys", epoch, n, ev: [0, c.codePointAt(0)!] });
    key(1, text[0]!);
    key(3, text[2]!);
    key(4, text[3]!);
    const fix = await ana!.wait("correction");
    expect(fix.typing).toMatchObject({ index: 1, errors: 0 });
    expect(ana!.inbox.filter((m) => m.t === "correction")).toHaveLength(1);
  });

  test("una frase con emoji se puede terminar", async () => {
    const { players: [ana, beto], cds } = await start("Ana", "Beto");
    await inside(code, (r) => { r.room.text = "a🏇ñ"; });
    await openGate(code);
    ana!.type("a🏇ñ", cds[0]!.epoch);
    await ana!.wait("finished");
    beto!.send({ t: "leave" });
    const end = await ana!.wait("roundEnd");
    expect(end.results[0]).toMatchObject({ status: "finished", charsTyped: 3 });
  });
});

describe("conexión", () => {
  test("reconectarse a media carrera conserva el avance y permite seguir", async () => {
    const { players: [ana, beto], cds, text } = await start("Ana", "Beto");
    await openGate(code);
    ana!.type(text.slice(0, 6), cds[0]!.epoch);
    await until(() => beto!.last("tick")?.players[0]?.index === 6, "avance");

    ana!.ws.close();
    await until(() => beto!.last("players")?.players[0]?.connected === false, "desconexión");
    const again = await join(code, "Ana");
    const race = again.last("welcome")!.race!;
    expect(race.typing.index).toBe(6);
    expect(race.text).toBe(text);

    again.type(text.slice(6, 9), race.epoch);
    await until(() => beto!.last("tick")?.players[0]?.index === 9, "avance tras volver");
  });

  test("el servidor contesta el cierre del navegador", async () => {
    const ana = await join(code, "Ana");
    ana.ws.close(3000);
    await until(() => ana.closed, "respuesta al cierre");
    expect(ana.closed!.code).toBe(3000);
  });

  test("el cierre del socket viejo no desconecta al nuevo", async () => {
    const { players: [ana, beto] } = await start("Ana", "Beto");
    await openGate(code);
    const again = await join(code, "Ana");
    await until(() => ana!.closed, "cierre del viejo");
    expect(ana!.closed!.code).toBe(CLOSE_REPLACED);
    ana!.ws.close();
    await new Promise((r) => setTimeout(r, 50));
    expect(beto!.last("players")!.players[0]!.connected).toBe(true);
    expect(again.closed).toBeNull();
  });

  test("a quien no vuelve se le da por perdido y la ronda cierra", async () => {
    const { players: [ana, beto], cds, text } = await start("Ana", "Beto");
    await openGate(code);
    beto!.ws.close();
    await until(() => ana!.last("players")?.players[1]?.connected === false, "desconexión");
    ana!.type(text, cds[0]!.epoch);
    await ana!.wait("finished");
    expect(ana!.last("roundEnd")).toBeUndefined(); // sigue en su margen

    await inside(code, async (r) => {
      r.slots[1]!.disconnectedAt = Date.now() - 60_000;
      await r.onTimer("grace");
    });
    const end = await ana!.wait("roundEnd");
    expect(end.results.map((r) => r.status)).toEqual(["finished", "disconnected"]);
  });

  test("quien vuelve tarde ve que ya quedó fuera de la ronda", async () => {
    const { players: [, beto] } = await start("Ana", "Beto");
    await openGate(code);
    beto!.ws.close();
    await until(() => beto!.closed, "cierre");
    await inside(code, async (r) => {
      r.slots[1]!.disconnectedAt = Date.now() - 60_000;
      await r.onTimer("grace");
    });
    expect((await join(code, "Beto")).last("welcome")!.race!.typing.done).toBe(true);
  });

  test("si la sala se va de memoria, el avance sigue ahí", async () => {
    const { players: [ana], cds, text } = await start("Ana", "Beto");
    await openGate(code);
    ana!.type(text.slice(0, 7), cds[0]!.epoch);
    await until(() => ana!.last("tick")?.players[0]?.index === 7, "avance");
    await new Promise((r) => setTimeout(r, 1100)); // el guardado diferido
    await evictDurableObject(roomStub(code));
    expect(await inside(code, (r) => r.slots[0]!.run!.typing.index)).toBe(7);
  });
});

describe("partida", () => {
  test("dos «iniciar» seguidos crean una sola ronda", async () => {
    const ana = await join(code, "Ana");
    ana.send({ t: "start" });
    ana.send({ t: "start" });
    await ana.wait("countdown");
    await new Promise((r) => setTimeout(r, 100));
    expect(ana.inbox.filter((m) => m.t === "countdown")).toHaveLength(1);
    expect(await inside(code, (r) => r.room.round)).toBe(1);
  });

  test("si el dueño se va entre rondas, otro puede continuar", async () => {
    const { players: [ana, beto] } = await start("Ana", "Beto");
    await openGate(code);
    await inside(code, (r) => r.onTimer("hardCap"));
    await beto!.wait("roundEnd");
    ana!.send({ t: "leave" });
    await until(() => beto!.last("players")?.players[1]?.isOwner, "relevo");

    const seen = beto!.inbox.length;
    beto!.send({ t: "start" });
    expect((await beto!.wait("countdown", seen)).round).toBe(2);
  });

  test("cierres simultáneos puntúan una sola vez", async () => {
    const { players: [ana, beto], cds, text } = await start("Ana", "Beto");
    await openGate(code);
    ana!.type(text, cds[0]!.epoch);
    beto!.type(text, cds[1]!.epoch);
    await ana!.wait("roundEnd");
    await inside(code, (r) => Promise.all([r.onTimer("hardCap"), r.onTimer("finishGrace")]));
    expect(ana!.inbox.filter((m) => m.t === "roundEnd")).toHaveLength(1);
    expect(ana!.last("roundEnd")!.standings.map((s) => s.totalPoints)).toEqual([25, 18]);
  });

  test("un tope vencido de la ronda anterior no cierra la nueva", async () => {
    const { players: [ana] } = await start("Ana", "Beto");
    await openGate(code);
    const seen = ana!.inbox.length;
    await inside(code, async (r) => {
      const past = Date.now() - 1;
      await r.timers.set("finishGrace", past);
      await r.timers.set("hardCap", past);
      const onTimer = r.onTimer.bind(r);
      // Mientras se procesa el primero, la ronda termina y empieza otra.
      r.onTimer = async (kind) => {
        await onTimer(kind);
        if (r.room.phase === "intermission") await r.startNextRound();
      };
      await r.alarm();
      expect(r.room).toMatchObject({ round: 2, phase: "countdown" });
    });
    await ana!.wait("countdown", seen);
  });

  test("una sala inactiva se cierra; una con actividad reprograma el aviso", async () => {
    const ana = await join(code, "Ana");
    await inside(code, (r) => r.onTimer("idle"));
    expect(ana.last("roomClosed")).toBeUndefined();
    await inside(code, async (r) => {
      r.room.lastActivity = 0;
      await r.onTimer("idle");
    });
    await ana.wait("roomClosed");
    expect(await inside(code, async (_, s) => (await s.storage.list()).size)).toBe(0);
  });

  test("inundar el socket lo cierra en vez de perder teclas en silencio", async () => {
    const ana = await join(code, "Ana");
    for (let i = 0; i < 260; i++) ana.send({ t: "ping", n: i, tc: 0 });
    await until(() => ana.closed, "cierre");
    expect(ana.closed!.code).toBe(4008);
  });
});

describe("ranked", () => {
  test("solo entran los emparejados, y nadie necesita pulsar «iniciar»", async () => {
    const [a, b, intruso] = await Promise.all(["Ana", "Beto", "Caro"].map(createUser));
    await env.DB.prepare("INSERT OR IGNORE INTO seasons VALUES ('T1', 'T1', 0, 9e15, 'active', NULL)").run();
    const ranked = { seasonId: "T1", roster: [a!, b!] };
    const ana = await join(code, "Ana", { user: a!, ranked });
    expect((await tryJoin(code, "Caro", { user: intruso! })).status).toBe(403);
    expect((await tryJoin(code, "Invitado")).status).toBe(403);
    await join(code, "Beto", { user: b!, ranked });

    ana.send({ t: "start" });
    await new Promise((r) => setTimeout(r, 50));
    expect(ana.last("countdown")).toBeUndefined();
    await inside(code, (r) => r.onTimer("autoStart"));
    expect((await ana.wait("countdown")).round).toBe(1);
  });

  test("sin rivales, la sala se cierra en vez de jugarse sola", async () => {
    const a = await createUser("Ana");
    const ana = await join(code, "Ana", { user: a, ranked: { seasonId: "T1", roster: [a, "otro"] } });
    await inside(code, (r) => r.onTimer("autoStart"));
    await ana.wait("roomClosed");
  });
});

describe("persistencia", () => {
  test("una partida completa llega a D1, con la media de TODAS sus rondas", async () => {
    const a = await createUser("Ana");
    const ana = await join(code, "Ana", { user: a });
    const beto = await join(code, "Beto");
    const wpms: number[] = [];
    for (let round = 1; round <= 3; round++) {
      const seen = ana.inbox.length;
      ana.send({ t: "start" });
      const cd = await ana.wait("countdown", seen);
      const other = await beto.wait("countdown", 0);
      await until(() => beto.last("countdown")?.round === round, "ronda de Beto");
      await openGate(code, 20_000 * round);
      ana.newEpoch();
      beto.newEpoch();
      ana.type(cd.text, cd.epoch);
      beto.type(cd.text, beto.last("countdown")?.epoch ?? other.epoch);
      const end = await ana.wait("roundEnd", seen);
      wpms.push(end.results.find((r) => r.nickname === "Ana")!.wpm);
    }
    await inside(code, (r) => r.persistence.drain());

    expect(new Set(wpms).size).toBeGreaterThan(1);
    const row = await one<{ avg_wpm: number }>("SELECT avg_wpm FROM match_results WHERE user_id = ?", a);
    expect(row!.avg_wpm).toBe(Math.round(wpms.reduce((x, y) => x + y, 0) / 3));
    expect(await one("SELECT races, matches FROM user_stats WHERE user_id = ?", a)).toEqual({ races: 3, matches: 1 });
    expect((await one<{ c: number }>("SELECT COUNT(*) c FROM ghosts WHERE user_id = ? AND is_pb = 1", a))!.c)
      .toBeGreaterThan(0);
  });
});
