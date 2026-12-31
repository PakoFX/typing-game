import { beforeEach, describe, expect, test } from "vitest";
import { MAX_PLAYERS, SILK_COLORS } from "../../src/shared/constants";
import { createUser, env, inside, join, one, openGate, ORIGIN, tryJoin, until, worker } from "./helpers";

let n = 0;
let code = "";
beforeEach(async () => {
  code = `SALA${String(++n).padStart(2, "0")}`;
  await env.DB.prepare("DELETE FROM open_rooms").run();
});

async function register(username: string) {
  const res = await call("POST", "/api/auth/register", { username, password: "clave-de-prueba-larga" });
  const { user } = await res.json<{ user: { id: string } }>();
  return { id: user.id, cookie: res.headers.get("set-cookie")!.split(";")[0]! };
}
const call = (method: string, path: string, body?: object, cookie = "", ip = "1.1.1.1") => worker.fetch(ORIGIN + path, {
  method, headers: { origin: ORIGIN, "content-type": "application/json", cookie, "cf-connecting-ip": ip },
  body: body && JSON.stringify(body),
});
interface Listed { code: string; host: string; people: number; bots: number; joinable: boolean; friends: string[]; access: string }
const list = async (cookie = "") => (await (await call("GET", "/api/rooms", undefined, cookie)).json<{ rooms: Listed[] }>()).rooms;
const enter = async (body: object, cookie = "", ip?: string) => {
  const res = await call("POST", "/api/rooms/enter", { room: code, ...body }, cookie, ip);
  const data = await res.json<{ reason?: string; ok?: boolean }>();
  return data.ok ? "ok" : data.reason ?? res.status;
};
const listed = (what: string, check: (rows: Listed[]) => boolean, cookie = "") => settle(async () => check(await list(cookie)), what);
async function settle(check: () => Promise<boolean>, what: string) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`no pasó: ${what}`);
}
const setAccess = async (owner: Awaited<ReturnType<typeof join>>, access: string, password?: string) => {
  const from = owner.inbox.length;
  owner.send({ t: "access", access, password });
  return (await owner.wait("settings", from)).access;
};

describe("la lista de salas", () => {
  test("una sala nace oculta; al hacerla pública sale, se actualiza y al vaciarse desaparece", async () => {
    const ana = await join(code, "Ana");
    expect(await list()).toEqual([]);
    expect(await setAccess(ana, "public")).toBe("public");
    await listed("sale", (r) => r.length === 1);
    expect((await list())[0]).toMatchObject({ code, host: "Ana", people: 1, bots: 0, joinable: true, access: "public" });

    ana.send({ t: "addBot", level: "facil" });
    const beto = await join(code, "Beto");
    await listed("dos personas y un bot", (r) => r[0]?.people === 2 && r[0].bots === 1);
    ana.send({ t: "start" });
    await listed("corriendo", (r) => (r[0] as Listed & { racing: boolean })?.racing === true);
    expect((await list())[0]!.joinable).toBe(true);

    beto.ws.close();
    ana.ws.close();
    await listed("vacía", (r) => r.length === 0);
  });

  test("al cerrarse por inactividad se quita, y no se enseñan ids ni reglas de más", async () => {
    const ana = await join(code, "Ana");
    await setAccess(ana, "public");
    await listed("sale", (r) => r.length === 1);
    expect(JSON.stringify(await list())).not.toMatch(/host_id|member|password|updated/);
    await inside(code, (r) => { r.room.lastActivity = 0; return r.onTimer("idle"); });
    await listed("cerrada", (r) => r.length === 0);
  });

  test("una sala que despierta sin nadie conectado no vuelve a la lista", async () => {
    await setAccess(await join(code, "Ana"), "public");
    await listed("sale", (r) => r.length === 1);
    await inside(code, async (r) => { r.sockets.isOpen = () => false; await r.save(); });
    await listed("se quita", (r) => r.length === 0);
  });

  test("una fila olvidada no se enseña", async () => {
    await env.DB.prepare("INSERT INTO open_rooms VALUES ('VIEJA1','public','X',NULL,1,0,'lobby','{}','[]',?)")
      .bind(Date.now() - 46 * 60_000).run();
    expect(await list()).toEqual([]);
  });

  test("tocar una sala que ya no existe la quita de la lista", async () => {
    await env.DB.prepare("INSERT INTO open_rooms VALUES (?,'public','X',NULL,1,0,'lobby','{}','[]',?)")
      .bind(code, Date.now() - 60_000).run();
    expect(await list()).toHaveLength(1);
    expect(await enter({})).toBe("not_found");
    expect(await list()).toEqual([]);
  });
});

describe("contraseña", () => {
  test("sin ella nadie entra ni mira; con ella sí, y quien ya estaba no la necesita", async () => {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    expect(await setAccess(ana, "password", "secreta")).toBe("password");
    expect((await tryJoin(code, "Caro")).status).toBe(403);
    expect((await tryJoin(code, "Caro", { watch: true })).status).toBe(403);
    beto.ws.close();
    await join(code, "Beto");

    const { cookie } = await register("CaroClave");
    expect(await enter({}, cookie)).toBe("password_required");
    expect(await enter({ password: "otra" }, cookie)).toBe("wrong_password");
    expect(await enter({ password: "secreta" }, cookie)).toBe("ok");
    const { id } = (await one<{ id: string }>("SELECT id FROM users WHERE username = 'CaroClave'"))!;
    await join(code, "Caro", { user: id });
    // No se guarda en claro ni se cuenta a nadie.
    expect(await inside(code, (r) => JSON.stringify(r.room))).not.toContain("secreta");
    expect(JSON.stringify(ana.inbox)).not.toContain("secreta");
  });

  test("un invitado queda reconocido por su cookie", async () => {
    await setAccess(await join(code, "Ana"), "password", "secreta");
    const res = await call("POST", "/api/rooms/enter", { room: code, password: "secreta" });
    const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
    const socket = await worker.fetch(`${ORIGIN}/ws/room?room=${code}&name=Eva`, { headers: { upgrade: "websocket", origin: ORIGIN, cookie } });
    expect(socket.status).toBe(101);
    socket.webSocket!.accept();
    expect(await enter({}, "", "9.9.9.9")).toBe("password_required");
  });

  test("probar contraseñas se frena, y cambiarla olvida a quien sabía la anterior", async () => {
    const ana = await join(code, "Ana");
    await setAccess(ana, "password", "secreta");
    for (let i = 0; i < 5; i++) expect(await enter({ password: `no${i}` }, "", "2.2.2.2")).toBe("wrong_password");
    expect(await enter({ password: "secreta" }, "", "2.2.2.2")).toBe(429);

    const { cookie } = await register("SabeVieja");
    expect(await enter({ password: "secreta" }, cookie)).toBe("ok");
    await setAccess(ana, "password", "nueva");
    expect(await enter({}, cookie)).toBe("password_required");
  });

  test("solo quien manda la cambia, y no se puede pedir contraseña sin ponerla", async () => {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    beto.send({ t: "access", access: "public" });
    ana.send({ t: "access", access: "password" });
    ana.send({ t: "access", access: "friends" }); // es invitada: no tiene amigos
    expect(await setAccess(ana, "public")).toBe("public");
    expect(ana.inbox.filter((m) => m.t === "settings")).toHaveLength(1);
  });
});

describe("amigos", () => {
  const friends = async (cookie: string) => (await call("GET", "/api/friends", undefined, cookie)).json<{
    friends: { username: string; room: { code: string } | null }[]; incoming: string[]; outgoing: string[];
  }>();
  const add = async (body: object, cookie: string) => (await call("POST", "/api/friends/add", body, cookie)).json<{ friends?: boolean; error?: string }>();

  test("pedir, aceptar y quitar; nadie se acepta a sí mismo", async () => {
    const [ana, beto] = [await register("AnaAmiga"), await register("BetoAmigo")];
    expect((await call("GET", "/api/friends")).status).toBe(401);
    expect(await add({ username: "anaamiga" }, ana.cookie)).toMatchObject({ error: "Ese eres tú." });
    expect(await add({ username: "nadie-asi" }, ana.cookie)).toHaveProperty("error");

    expect(await add({ username: "betoamigo" }, ana.cookie)).toMatchObject({ friends: false });
    expect(await add({ username: "BetoAmigo" }, ana.cookie)).toMatchObject({ friends: false }); // insistir no acepta
    expect(await friends(ana.cookie)).toMatchObject({ friends: [], outgoing: ["BetoAmigo"] });
    expect(await friends(beto.cookie)).toMatchObject({ friends: [], incoming: ["AnaAmiga"] });

    expect(await add({ username: "AnaAmiga" }, beto.cookie)).toMatchObject({ friends: true });
    expect((await friends(ana.cookie)).friends).toEqual([{ username: "BetoAmigo", status: "online", room: null }]);
    await call("POST", "/api/friends/remove", { username: "BetoAmigo" }, ana.cookie);
    expect(await friends(beto.cookie)).toEqual({ friends: [], incoming: [], outgoing: [], invites: [] });
  });

  test("«solo amigos»: la ven y entran ellos, y nadie más", async () => {
    const [ana, beto, caro] = [await register("AnaSala"), await register("BetoSala"), await register("CaroSala")];
    await add({ username: "BetoSala" }, ana.cookie);
    expect(await enter({}, beto.cookie)).toBe("not_found");
    const host = await join(code, "Ana", { user: ana.id });
    await setAccess(host, "friends");
    // Una solicitud sin contestar todavía no es amistad.
    expect(await enter({}, beto.cookie)).toBe("friends_only");
    await add({ username: "AnaSala" }, beto.cookie);

    await listed("Beto la ve", (r) => r.length === 1 && r[0]!.friends[0] === "AnaSala", beto.cookie);
    expect(await list(caro.cookie)).toEqual([]);
    expect(await list()).toEqual([]);
    expect(await enter({}, beto.cookie)).toBe("ok");
    expect(await enter({}, caro.cookie)).toBe("friends_only");
    expect(await enter({ watch: true }, caro.cookie)).toBe("friends_only");
    expect((await tryJoin(code, "Caro", { user: caro.id })).status).toBe(403);
    expect((await friends(beto.cookie)).friends).toMatchObject([{ username: "AnaSala", room: { code } }]);

    // Ana se va y la hereda un invitado que entró antes: queda con el código, no cerrada para todos.
    host.send({ t: "access", access: "code" });
    await join(code, "Eva");
    await setAccess(host, "friends");
    host.send({ t: "leave" });
    await until(async () => await inside(code, (r) => r.room.access) === "code", "acceso con código");
  });

  test("desde la sala se agrega por lugar; quien no está en ella no puede preguntar", async () => {
    const [ana, beto, caro] = [await register("AnaLugar"), await register("BetoLugar"), await register("CaroLugar")];
    await join(code, "Ana", { user: ana.id });
    await join(code, "Otro apodo", { user: beto.id });
    await join(code, "Invitada");
    expect(await add({ room: code, slot: 1 }, ana.cookie)).toEqual({ username: "BetoLugar", friends: false });
    expect(await add({ room: code, slot: 2 }, ana.cookie)).toHaveProperty("error");
    expect(await add({ room: code, slot: 0 }, caro.cookie)).toHaveProperty("error");
  });

  test("la sala dice con quién ya hay amistad o solicitud, sin revelar cuentas", async () => {
    const [ana, beto, caro] = [await register("AnaLazo"), await register("BetoLazo"), await register("CaroLazo")];
    await join(code, "Ana", { user: ana.id });
    await join(code, "Apodo", { user: beto.id });
    await join(code, "Invitada");
    const ties = async (cookie: string) =>
      (await call("GET", `/api/friends/room?room=${code}`, undefined, cookie)).json<{ ties: object; here: string[] }>();
    expect(await ties(ana.cookie)).toEqual({ ties: {}, here: [] });
    await add({ room: code, slot: 1 }, ana.cookie);
    expect(await ties(ana.cookie)).toEqual({ ties: { 1: "outgoing" }, here: [] });
    expect(await ties(beto.cookie)).toEqual({ ties: { 0: "incoming" }, here: [] });
    await add({ room: code, slot: 0 }, beto.cookie);
    expect(await ties(ana.cookie)).toEqual({ ties: { 1: "friends" }, here: ["BetoLazo"] });
    // Quien no está en la sala no se entera de quién hay, aunque tenga amistad con alguien de ella.
    await add({ username: "AnaLazo" }, caro.cookie);
    expect(await ties(caro.cookie)).toEqual({ ties: {}, here: [] });
    expect((await call("GET", `/api/friends/room?room=${code}`)).status).toBe(401);
  });

  async function pals(...names: string[]) {
    const [host, ...rest] = await Promise.all(names.map(register));
    for (const [i, pal] of rest.entries()) {
      await add({ username: names[i + 1] }, host!.cookie);
      await add({ username: names[0] }, pal.cookie);
    }
    return [host!, ...rest];
  }
  const invite = async (username: string, cookie: string, room = code) => {
    const res = await call("POST", "/api/friends/invite", { username, room }, cookie);
    return res.status === 200 ? "ok" : `${res.status}`;
  };
  const invites = async (cookie: string) => (await call("GET", "/api/friends", undefined, cookie))
    .json<{ invites: object[] }>().then((r) => r.invites);

  test("se ve quién está en línea, jugando o desconectado", async () => {
    const [ana, beto] = await pals("AnaVe", "BetoVe");
    const status = async () => (await friends(ana!.cookie)).friends.map((f) => (f as unknown as { status: string }).status);
    expect(await status()).toEqual(["offline"]);
    await friends(beto!.cookie);
    expect(await status()).toEqual(["online"]);
    await call("GET", "/api/friends?busy=1", undefined, beto!.cookie);
    expect(await status()).toEqual(["busy"]);
    await env.DB.prepare("UPDATE presence SET seen_at = seen_at - 80000 WHERE user_id = ?").bind(beto!.id).run();
    expect(await status()).toEqual(["offline"]);
  });

  test("quien organiza invita y su amigo entra sin contraseña; los demás no", async () => {
    const [ana, beto, caro] = await pals("AnaInv", "BetoInv", "CaroInv");
    expect(await invite("BetoInv", ana!.cookie)).toBe("409"); // Ana no está en la sala
    const host = await join(code, "Ana", { user: ana!.id });
    await setAccess(host, "password", "secreta");
    expect(await enter({}, beto!.cookie)).toBe("password_required");
    expect(await invite("BetoInv", ana!.cookie)).toBe("ok");
    expect(await invites(beto!.cookie)).toEqual([{ from: "AnaInv", room: code }]);
    expect(await invites(caro!.cookie)).toEqual([]);
    expect(await enter({}, beto!.cookie)).toBe("ok");
    expect(await enter({}, caro!.cookie)).toBe("password_required");

    await call("POST", "/api/friends/dismiss", { username: "AnaInv" }, beto!.cookie);
    expect(await invites(beto!.cookie)).toEqual([]);
    expect(await invite("BetoInv", ana!.cookie)).toBe("429"); // no se insiste enseguida
    // Cambiar el acceso anula las invitaciones.
    await setAccess(host, "password", "otra");
    expect(await enter({}, beto!.cookie)).toBe("password_required");
  });

  test("la invitación de otra persona avisa, pero no abre la puerta; y solo se invita a amigos", async () => {
    const [ana, beto] = await pals("AnaDos", "BetoDos");
    const [host, extra] = await pals("JefeDos", "NadieDos");
    const owner = await join(code, "Jefe", { user: host!.id });
    await join(code, "Ana", { user: ana!.id });
    expect(await invite("NadieDos", ana!.cookie)).toBe("403");
    expect(await invite("JefeDos", ana!.cookie)).toBe("403");
    await setAccess(owner, "password", "secreta");
    expect(await invite("BetoDos", ana!.cookie)).toBe("ok");
    expect(await enter({}, beto!.cookie)).toBe("password_required");
    await setAccess(owner, "friends");
    expect(await invite("BetoDos", ana!.cookie)).toBe("409");
    await join(code, "Nadie", { user: extra!.id });
    expect(await invite("NadieDos", host!.cookie)).toBe("409"); // ya está dentro
  });

  test("volver a invitar a quien se sacó le permite regresar; al borrar la cuenta no queda rastro", async () => {
    const [ana, beto] = await pals("AnaTres", "BetoTres");
    const host = await join(code, "Ana", { user: ana!.id });
    const guest = await join(code, "Beto", { user: beto!.id });
    host.send({ t: "kick", slot: 1 });
    await until(() => guest.closed, "expulsión");
    expect(await enter({}, beto!.cookie)).toBe("kicked");
    expect(await invite("BetoTres", ana!.cookie)).toBe("ok");
    expect(await enter({}, beto!.cookie)).toBe("ok");
    await friends(ana!.cookie);
    await call("POST", "/api/auth/delete", { username: "AnaTres", password: "clave-de-prueba-larga" }, ana!.cookie);
    expect(await one("SELECT 1 FROM room_invites WHERE from_id = ?", ana!.id)).toBeNull();
    expect(await one("SELECT 1 FROM presence WHERE user_id = ?", ana!.id)).toBeNull();
  });

  test("borrar la cuenta borra sus amistades", async () => {
    const [ana, beto] = [await register("AnaBorra"), await register("BetoBorra")];
    await add({ username: "BetoBorra" }, ana.cookie);
    const res = await call("POST", "/api/auth/delete", { username: "AnaBorra", password: "clave-de-prueba-larga" }, ana.cookie);
    expect(res.status).toBe(200);
    expect(await one("SELECT 1 FROM friendships WHERE ? IN (low_id, high_id)", beto.id)).toBeNull();
  });
});

test("a quien se saca no puede volver, y solo saca quien manda", async () => {
  const id = await createUser("Beto");
  const ana = await join(code, "Ana");
  const beto = await join(code, "Beto", { user: id });
  beto.send({ t: "kick", slot: 0 });
  ana.send({ t: "kick", slot: 0 }); // a sí misma, no
  ana.send({ t: "kick", slot: 1 });
  await until(() => beto.closed, "expulsión");
  expect(beto.closed!.code).toBe(4010);
  await until(() => ana.last("players")?.players.length === 1, "solo queda Ana");
  expect(await (await tryJoin(code, "Beto", { user: id })).json()).toEqual({ error: "kicked" });
  expect((await tryJoin(code, "Beto", { user: id, watch: true })).status).toBe(403);
});

test("entrar avisa si no existe o si está llena; en carrera los bots ya no ceden su lugar", async () => {
  expect(await enter({})).toBe("not_found");
  const ana = await join(code, "Ana");
  for (let i = 1; i < MAX_PLAYERS; i++) ana.send({ t: "addBot", level: "facil" });
  await until(() => ana.last("players")?.players.length === MAX_PLAYERS, "bots");
  expect(await enter({})).toBe("ok");
  ana.send({ t: "start" });
  await ana.wait("countdown");
  expect(await enter({})).toBe("full");
  expect(await enter({ watch: true })).toBe("ok");
  expect((await tryJoin(code, "Beto")).status).toBe(409);
});

describe("entrar con la carrera empezada", () => {
  test("alguien nuevo corre desde el principio, cuenta en la ronda y en la siguiente", async () => {
    const ana = await join(code, "Ana");
    await join(code, "Beto");
    ana.send({ t: "start" });
    const cd = await ana.wait("countdown");
    await openGate(code);
    ana.type(cd.text.slice(0, 8), cd.epoch);
    await until(() => ana.last("tick")?.players[0]?.index === 8, "avance de Ana");

    const id = await createUser("CaroTarde");
    expect(await enter({})).toBe("ok");
    const caro = await join(code, "Caro", { user: id });
    const race = caro.last("welcome")!.race!;
    expect(race).toMatchObject({ text: cd.text, startAt: await inside(code, (r) => r.room.roundStartAt!), typing: { index: 0, done: false } });
    await until(() => ana.last("players")?.players.length === 3, "Ana la ve");
    caro.type(cd.text, race.epoch);
    await until(() => caro.last("finished") !== undefined, "Caro llega primero");
    await inside(code, (r) => r.onTimer("hardCap"));
    const end = await ana.wait("roundEnd");
    expect(end.results[0]).toMatchObject({ slot: 2, status: "finished", points: 25 });
    expect(end.standings).toHaveLength(3);

    // Entre rondas también se entra, y corre la que sigue.
    const dani = await join(code, "Dani");
    expect(dani.last("welcome")!.phase).toBe("intermission");
    const from = dani.inbox.length;
    ana.send({ t: "start" });
    await dani.wait("countdown", from);
    expect(await inside(code, (r) => r.slots.every((s) => s.run !== null))).toBe(true);
  });

  test("quien se salió vuelve a su lugar y sigue en la misma ronda donde iba", async () => {
    const id = await createUser("BetoVuelve");
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto", { user: id });
    ana.send({ t: "start" });
    const cd = await beto.wait("countdown");
    await openGate(code);
    beto.type(cd.text.slice(0, 5), cd.epoch);
    await until(() => ana.last("tick")?.players[1]?.index === 5, "avance de Beto");
    beto.send({ t: "leave" });
    await until(() => ana.last("players")?.players[1]?.connected === false, "salida");

    const back = await join(code, "Beto", { user: id });
    expect(back.last("welcome")).toMatchObject({ you: { slot: 1 }, race: { round: 1, typing: { index: 5, done: false } } });
    back.type(cd.text.slice(5, 7), back.last("welcome")!.race!.epoch, 61_000);
    await until(() => ana.last("tick")?.players[1]?.index === 7, "sigue avanzando");
  });
});

test("pasar el mando: solo quien manda, y solo a una persona presente", async () => {
  const ana = await join(code, "Ana");
  const beto = await join(code, "Beto");
  ana.send({ t: "addBot", level: "facil" });
  await until(() => ana.last("players")?.players.length === 3, "bot");
  beto.send({ t: "handOver", slot: 1 });
  ana.send({ t: "handOver", slot: 2 }); // un bot
  ana.send({ t: "handOver", slot: 9 });
  ana.send({ t: "handOver", slot: 1 });
  await until(() => beto.last("players")?.players[1]?.isOwner === true, "Beto manda");
  expect(beto.last("players")!.players.map((p) => p.isOwner)).toEqual([false, true, false]);
  expect(await setAccess(beto, "public")).toBe("public");
  ana.send({ t: "kick", slot: 1 });
  await new Promise((r) => setTimeout(r, 60));
  expect(beto.closed).toBeFalsy();
});

test("cien personas a la vez: entran, comparten colores, corren con poderes y se guarda todo", async () => {
  const users = await Promise.all(Array.from({ length: 30 }, (_, i) => createUser(`Cien${i}`)));
  const people: Awaited<ReturnType<typeof join>>[] = [];
  for (let i = 0; i < 100; i++) people.push(await join(code, `J${i}`, i < 30 ? { user: users[i] } : {}));
  expect((await tryJoin(code, "Una más")).status).toBe(409);
  const [ana, beto] = people;
  const seen = await until(() => ana!.last("players")?.players.length === 100 && ana!.last("players"), "las cien");
  for (const c of SILK_COLORS) expect(seen.players.filter((p) => p.color === c.hex)).toHaveLength(10);

  ana!.send({ t: "settings", settings: { powers: true, difficulty: "dificil", totalRounds: 1 } });
  ana!.send({ t: "start" });
  const cd = await ana!.wait("countdown");
  await openGate(code);
  await inside(code, (r) => { for (const s of r.slots) s.run!.points = 7; });

  // El segundo lodo a todos no alcanza a quien se acaba de levantar ni a quien sigue en el suelo.
  ana!.send({ t: "power", kind: "storm" });
  const first = await ana!.wait("power");
  expect(first.hits).toHaveLength(99);
  const from = ana!.inbox.length;
  beto!.send({ t: "power", kind: "storm" });
  expect((await ana!.wait("power", from)).hits).toEqual([{ slot: 0, blocked: false }]);

  await inside(code, (r) => { for (const s of r.slots) s.run!.typing = { ...s.run!.typing, state: "normal", trippedUntil: null }; });
  await Promise.all(people.map(async (p) => {
    p.type(cd.text, await inside(code, (r) => r.slots[people.indexOf(p)]!.epoch));
  }));
  const end = await ana!.wait("roundEnd");
  expect(end.results.filter((r) => r.status === "finished")).toHaveLength(100);
  expect(end.results.filter((r) => r.points > 0)).toHaveLength(10);
  await inside(code, (r) => r.persistence.drain());
  expect(await inside(code, (r) => r.persistence.pending)).toBe(false);
  expect(await one("SELECT player_count AS n, (SELECT COUNT(*) FROM match_results WHERE match_id = m.id) AS filas FROM matches m WHERE room_code = ?", code))
    .toEqual({ n: 100, filas: 100 });
  const bytes = await inside(code, (r) => JSON.stringify({ room: r.room, slots: r.slots }).length);
  console.log("PESO tick", JSON.stringify(ana!.last("tick")).length, "estado", bytes);
}, 30_000);

describe("tope de gente conectada", () => {
  const load = () => one<{ n: number }>("SELECT COALESCE(SUM(people), 0) AS n FROM room_load WHERE code = ?", code).then((r) => r!.n);

  test("cuenta a quien está en cualquier sala, también las que no salen en la lista", async () => {
    const ana = await join(code, "Ana");
    const beto = await join(code, "Beto");
    ana.send({ t: "addBot", level: "facil" });
    await expect.poll(load).toBe(2);
    beto.send({ t: "leave" });
    await expect.poll(load).toBe(1);
    ana.send({ t: "leave" });
    await expect.poll(load).toBe(0);
  });

  test("lleno: no se abre otra sala, pero sí se entra a una abierta", async () => {
    const ana = await join(code, "Ana");
    const open = () => call("POST", "/api/rooms", {});
    const socket = (query: string) => worker.fetch(`${ORIGIN}/ws/room?${query}`, { headers: { origin: ORIGIN, upgrade: "websocket" } });
    expect((await open()).status).toBe(200);
    await env.DB.prepare("INSERT INTO room_load VALUES ('OTRA00', 500, ?)").bind(Date.now()).run();
    const refused = await open();
    expect(refused.status).toBe(503);
    expect(await refused.json()).toMatchObject({ reason: "server_full" });
    expect((await socket("room=NUEVA0&name=X&create=1")).status).toBe(503);
    expect((await socket(`room=${code}&name=Beto`)).status).toBe(101);
    // Una fila vieja es de una sala que ya no está.
    await env.DB.prepare("UPDATE room_load SET updated_at = 1 WHERE code = 'OTRA00'").run();
    expect((await open()).status).toBe(200);
    await env.DB.prepare("DELETE FROM room_load").run();
    ana.ws.close();
  });
});
