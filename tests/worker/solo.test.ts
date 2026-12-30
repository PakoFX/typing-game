import { expect, test } from "vitest";
import { encodeGhost } from "../../src/shared/ghost";
import { ulid } from "../../src/shared/ids";
import { keyStatsBatch } from "../../src/worker/lib/key-stats";
import { createUser, env, one, ORIGIN, worker } from "./helpers";

async function register(username: string) {
  const res = await worker.fetch(`${ORIGIN}/api/auth/register`, {
    method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ username, password: "clave-de-prueba-larga" }),
  });
  expect(res.status).toBe(200);
  const { user } = await res.json<{ user: { id: string } }>();
  return { id: user.id, cookie: res.headers.get("set-cookie")!.split(";")[0]! };
}

const get = (path: string, cookie = "") => worker.fetch(ORIGIN + path, { headers: { cookie } });
const challenge = (id: string) => get(`/api/ghosts/challenge?id=${id}`);
const practice = (cookie = "", exclude = "") => get(`/api/practice?lang=es&exclude=${exclude}`, cookie);
const submit = (body: object, cookie = "") => worker.fetch(`${ORIGIN}/api/solo/result`, {
  method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", cookie },
  body: JSON.stringify(body),
});

async function attempt(step = 100) {
  const phrase = (await one<{ id: string; text: string }>(
    "SELECT id, text FROM phrases WHERE lang = 'es' AND text LIKE 'El %' ORDER BY id LIMIT 1",
  ))!;
  const charTimes = Array.from(phrase.text, (_, i) => (i + 1) * step);
  const durationMs = charTimes.length * step;
  const ghost = btoa(String.fromCharCode(...encodeGhost({
    charTimes, durationMs, errors: [[0, 10], [0, 20], [2, 30], [charTimes.length, 40]],
  })));
  return { phrase, body: {
    phraseId: phrase.id, charsTyped: charTimes.length, charsTotal: charTimes.length,
    errors: 4, durationMs, ghost,
  } };
}

test("el enlace privado funciona sin sesión aun si el récord cambia y solo revela el reto", async () => {
  const { id, cookie } = await register("Pako");
  const { phrase, body } = await attempt();
  const result = await (await submit(body, cookie)).json<{ ghostId: string }>();
  expect(result).toMatchObject({ ghostSaved: true, ghostId: expect.any(String) });
  expect(await (await submit((await attempt(80)).body, cookie)).json()).toMatchObject({ ghostSaved: true });
  expect(await one("SELECT visibility, is_pb FROM ghosts WHERE id = ?", result.ghostId))
    .toEqual({ visibility: "private", is_pb: 0 });
  expect(await (await challenge(result.ghostId)).json()).toEqual({
    phrase, username: "Pako",
    ghost: { id: result.ghostId, wpm: 120, durationMs: body.durationMs, data: body.ghost },
  });
  await env.DB.prepare("UPDATE users SET deleted_at = 1 WHERE id = ?").bind(id).run();
  expect((await challenge(result.ghostId)).status).toBe(404);
});

test("rechaza identificadores inválidos y distingue los retos inexistentes", async () => {
  for (const id of ["", "abc", "Z".repeat(26), "0" + "I".repeat(25)]) {
    expect((await challenge(id)).status).toBe(400);
  }
  expect((await challenge(ulid())).status).toBe(404);
});

test("acumula teclas incluso sin récord e ignora espacios, índices inválidos y fantasmas rechazados", async () => {
  const { id, cookie } = await register("Teclas");
  const { phrase, body } = await attempt();
  expect(await (await submit(body)).json()).toMatchObject({ saved: false, ghostId: null });
  expect((await submit({ ...body, ghost: "%%%" }, cookie)).status).toBe(400);
  expect(await (await submit({ ...body, ghost: null }, cookie)).json()).toMatchObject({ ghostId: null });
  expect(await (await submit(body, cookie)).json()).toMatchObject({ ghostSaved: true });
  expect(await (await submit(body, cookie)).json()).toMatchObject({ ghostId: null, ghostSaved: false });
  expect(await one("SELECT hits, misses FROM key_stats WHERE user_id = ? AND ch = 'e'", id))
    .toEqual({ hits: 2 * (phrase.text.match(/e/gi) ?? []).length, misses: 4 });
  expect(await one("SELECT sum(hits) hits, sum(misses) misses FROM key_stats WHERE user_id = ?", id))
    .toEqual({ hits: 2 * [...phrase.text.replaceAll(" ", "")].length, misses: 4 });
});

test("la condición de guardado admite varios parámetros y protege todo el lote de teclas", async () => {
  const id = await createUser("Ana");
  const counts = [{ ch: "ñ", hits: 8, misses: 2 }, { ch: "a", hits: 3, misses: 1 }];
  for (const name of ["Ana", "Otra"]) {
    const statements = keyStatsBatch(env.DB, id, counts, {
      sql: "SELECT 1 FROM users WHERE id = ? AND username = ?", binds: [id, name],
    });
    expect(statements).toHaveLength(1);
    await env.DB.batch(statements);
  }
  expect(await one("SELECT sum(hits) hits, sum(misses) misses FROM key_stats WHERE user_id = ?", id))
    .toEqual({ hits: 11, misses: 3 });
});

test("practicar requiere sesión y ofrece una frase activa sin datos previos", async () => {
  expect((await practice()).status).toBe(401);
  const { cookie } = await register("Practica");
  const data = await (await practice(cookie)).json<{ phrase: { id: string } }>();
  const phrase = await one("SELECT id, text FROM phrases WHERE active = 1 AND lang = 'es' AND id = ?", data.phrase.id);
  expect(data).toEqual({ weak: [], phrase });
  const next = await (await practice(cookie, data.phrase.id)).json<{ phrase: { id: string } }>();
  expect(next.phrase.id).not.toBe(data.phrase.id);
});

test("la práctica elige entre las cinco frases activas con mayor concentración de la tecla", async () => {
  const { id, cookie } = await register("Aciertos");
  await env.DB.batch(keyStatsBatch(env.DB, id, [{ ch: "e", hits: 15, misses: 5 }]));
  const { results } = await env.DB.prepare("SELECT id, text FROM phrases WHERE active = 1 AND lang = 'es'")
    .all<{ id: string; text: string }>();
  const density = (text: string) => (text.match(/e/gi) ?? []).length / [...text].length;
  const threshold = results.map(p => density(p.text)).sort((a, b) => b - a)[4]!;
  const data = await (await practice(cookie)).json<{ weak: unknown[]; phrase: { text: string } }>();
  expect(data.weak).toEqual([{ ch: "e", hits: 15, misses: 5, accuracy: 0.75 }]);
  expect(results).toContainEqual(data.phrase);
  expect(density(data.phrase.text)).toBeGreaterThanOrEqual(threshold);
});

test("reintentar el mismo intento no suma dos veces y devuelve el mismo fantasma", async () => {
  const { id, cookie } = await register("Reintento");
  const { body } = await attempt();
  const sent = { ...body, attemptId: ulid() };
  const [first, again] = [await (await submit(sent, cookie)).json(), await (await submit(sent, cookie)).json()];
  expect(first).toMatchObject({ ghostId: sent.attemptId });
  expect(again).toEqual(first);
  expect(await one("SELECT races FROM user_stats WHERE user_id = ?", id)).toEqual({ races: 1 });
  expect(await one("SELECT MAX(hits) > 0 AS some, SUM(misses) AS misses FROM key_stats WHERE user_id = ?", id))
    .toEqual({ some: 1, misses: 2 });
});

test("la ficha separa celular y computadora, y solo se la enseña a su dueño", async () => {
  const { cookie } = await register("DosEquipos");
  const { body } = await attempt();
  const phone = { ...body, attemptId: ulid(), device: "phone" };
  for (const run of [phone, phone, { ...body, attemptId: ulid(), device: "pc" }, { ...body, device: "nevera" }]) {
    expect((await submit(run, cookie)).status).toBe(200);
  }
  interface Row { device: string; races: number; best_wpm: number }
  const mine = await (await get("/api/profile", cookie)).json<{ stats: Row; devices: Row[] }>();
  expect(mine.stats.races).toBe(3);
  expect(mine.devices.map((d) => [d.device, d.races, d.best_wpm]).sort()).toEqual([["pc", 1, 0], ["phone", 1, 0]]);
  expect(await (await get("/api/profile?user=DosEquipos")).json()).toMatchObject({ devices: [] });
});
