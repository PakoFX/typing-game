import { describe, expect, test } from "vitest";
import { encodeGhost } from "../../src/shared/ghost";
import { createSession } from "../../src/worker/lib/session";
import { recordFailure } from "../../src/worker/lib/throttle";
import { env, one, ORIGIN, worker } from "./helpers";

const post = (path: string, body: unknown, cookie = "") =>
  worker.fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0]!;
const socket = (query: string, headers: Record<string, string> = {}) =>
  worker.fetch(`${ORIGIN}/ws/room?${query}`, { headers: { upgrade: "websocket", origin: ORIGIN, ...headers } });

async function register(username: string) {
  const res = await post("/api/auth/register", { username, password: "clave-de-prueba-larga" });
  expect(res.status).toBe(200);
  return { cookie: cookieOf(res), id: ((await res.json()) as { user: { id: string } }).user.id };
}

describe("salas", () => {
  test("ranked=1 en la URL no basta para crear una sala de ranked", async () => {
    const { cookie } = await register("Tramposo");
    expect((await socket("room=ABCDEF&ranked=1&create=1", { cookie })).status).toBe(403);
    expect((await socket("room=ABCDEF&ranked=1&create=1")).status).toBe(403);
  });

  test("un invitado nuevo recibe la cookie con la que podrá volver a su sitio", async () => {
    const res = await socket("room=GHJKLM&create=1&name=Ana");
    expect(res.status).toBe(101);
    expect(res.headers.get("set-cookie")).toMatch(/^__Host-gid=/);
    res.webSocket!.accept();
    res.webSocket!.close();
  });

  test("origen ajeno, inválido o cookie corrupta no provocan un 500", async () => {
    expect((await socket("room=ABCDEF", { origin: "https://otro.test" })).status).toBe(403);
    expect((await socket("room=ABCDEF", { origin: "basura" })).status).toBe(403);
    const me = await worker.fetch(`${ORIGIN}/api/auth/me`, { headers: { cookie: "__Host-sid=%E0%A4%A" } });
    expect(me.status).toBe(200);
  });
});

describe("cuentas", () => {
  test("los fallos simultáneos se cuentan todos", async () => {
    await Promise.all(Array.from({ length: 6 }, () => recordFailure(env, ["u:x", "ip:x"])));
    expect(await one("SELECT fails, locked_until > 0 AS locked FROM auth_throttle WHERE key = 'u:x'"))
      .toEqual({ fails: 6, locked: 1 });
    expect(await one("SELECT fails, locked_until FROM auth_throttle WHERE key = 'ip:x'"))
      .toEqual({ fails: 6, locked_until: null });
  });

  test("no se abre sesión con una contraseña que acaba de cambiar", async () => {
    const { id } = await register("Tardio");
    const request = new Request(ORIGIN);
    expect(await createSession(env, request, id, new Uint8Array([1, 2, 3]))).toBeNull();
  });

  test("cambiar la contraseña cierra las demás sesiones y deja viva la nueva", async () => {
    const { cookie, id } = await register("Cambio");
    const res = await post("/api/auth/password",
      { current: "clave-de-prueba-larga", next: "otra-clave-bien-larga" }, cookie);
    expect(res.status).toBe(200);
    const who = async (c: string) =>
      ((await (await worker.fetch(`${ORIGIN}/api/auth/me`, { headers: { cookie: c } })).json()) as { guest: boolean }).guest;
    expect(await who(cookie)).toBe(true);
    expect(await who(cookieOf(res))).toBe(false);
    expect(await one("SELECT COUNT(*) c FROM sessions WHERE user_id = ?", id)).toEqual({ c: 1 });
  });
});

describe("modo solo", () => {
  const ghost = (chars: number, durationMs: number) =>
    btoa(String.fromCharCode(...encodeGhost({
      charTimes: Array.from({ length: chars }, (_, i) => (i + 1) * 100), errors: [], durationMs,
    })));

  test("guarda lo propio pero no entra en las tablas públicas", async () => {
    const { cookie, id } = await register("Solitario");
    const phrase = (await one<{ id: string; char_len: number }>("SELECT id, char_len FROM phrases LIMIT 1"))!;
    const body = {
      phraseId: phrase.id, charsTyped: phrase.char_len, charsTotal: phrase.char_len, errors: 0,
      durationMs: phrase.char_len * 100, ghost: ghost(phrase.char_len, phrase.char_len * 100),
    };
    const res = await post("/api/solo/result", body, cookie);
    expect(await res.json()).toMatchObject({ saved: true, ghostSaved: true });
    expect(await one("SELECT races, best_wpm FROM user_stats WHERE user_id = ?", id)).toEqual({ races: 1, best_wpm: 0 });
    expect(await one("SELECT * FROM wpm_board_daily WHERE user_id = ?", id)).toBeNull();
    expect(await one("SELECT visibility FROM ghosts WHERE user_id = ?", id)).toEqual({ visibility: "private" });

    for (const bad of ["%%%", ghost(3, 300)]) {
      expect((await post("/api/solo/result", { ...body, ghost: bad }, cookie)).status).toBe(400);
    }
    expect(await one("SELECT races FROM user_stats WHERE user_id = ?", id)).toEqual({ races: 1 });
  });
});
