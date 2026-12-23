import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DAILY_MAX, DAILY_ROUTINE_MAX, mailDayKey } from "../../src/worker/lib/mail-quota";
import { env, one, ORIGIN, worker } from "./helpers";

interface Mail { to: string[]; subject: string; text: string; html: string }
let mails: Mail[];
let google: Record<string, unknown> | null;
let tokenRequest: URLSearchParams;

beforeEach(async () => {
  // La base dura todo el archivo: el tope diario empieza de cero en cada prueba.
  await env.DB.prepare("DELETE FROM auth_throttle WHERE key LIKE 'maildia:%'").run();
  Object.assign(env, {
    SERVICES_BASE: "https://servicios.test", GOOGLE_CLIENT_ID: "cliente", GOOGLE_CLIENT_SECRET: "secreto",
    RESEND_API_KEY: "llave", EMAIL_FROM: "Caballos <no-responder@juego.test>",
  });
  mails = [];
  google = null;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/emails")) {
      mails.push(JSON.parse(init.body as string));
      return Response.json({ id: "1" });
    }
    if (url.endsWith("/token")) {
      tokenRequest = init.body as URLSearchParams;
      if (!google) return new Response("no", { status: 400 });
      return Response.json({ id_token: `x.${btoa(JSON.stringify(google))}.x` });
    }
    throw new Error(`petición inesperada: ${url}`);
  });
});
afterEach(() => vi.unstubAllGlobals());

const PASSWORD = "clave-de-prueba-larga";
let ip = 0;
const post = (path: string, body: unknown = {}, cookie = "") => worker.fetch(`${ORIGIN}/api/auth/${path}`, {
  method: "POST",
  headers: { origin: ORIGIN, cookie, "cf-connecting-ip": `10.0.0.${++ip}` },
  body: JSON.stringify(body),
});
const get = (path: string, cookie = "") =>
  worker.fetch(`${ORIGIN}/api/auth/${path}`, { headers: { cookie }, redirect: "manual" });
const cookies = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]!).filter((c) => !c.endsWith("="));
const who = async (cookie: string) =>
  ((await (await get("me", cookie)).json()) as { user: { username: string } | null }).user?.username;

async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(check()).toBe(true);
}
const tokenIn = (mail: Mail) => /#(?:confirmar|restablecer)=([\w-]{43})/.exec(mail.text)![1]!;

async function register(username: string, email?: string) {
  const res = await post("register", { username, password: PASSWORD, email });
  expect(res.status).toBe(200);
  const cookie = cookies(res)[0]!;
  if (email) {
    await until(() => mails.length > 0);
    expect((await post("email/confirm", { token: tokenIn(mails.pop()!) })).status).toBe(200);
  }
  return cookie;
}

describe("correo", () => {
  test("no queda en la cuenta hasta confirmarlo, y el enlace sirve una vez", async () => {
    const res = await post("register", { username: "Ana", password: PASSWORD, email: " Ana@Correo.MX " });
    const cookie = cookies(res)[0]!;
    await until(() => mails.length === 1);
    expect(mails[0]!.to).toEqual(["ana@correo.mx"]);
    expect(await (await get("account", cookie)).json()).toEqual({ email: null, google: false, hasPassword: true });

    const token = tokenIn(mails[0]!);
    expect(await one("SELECT COUNT(*) c FROM auth_tokens WHERE id = ?", token)).toEqual({ c: 0 }); // solo el hash
    expect((await post("email/confirm", { token })).status).toBe(200);
    expect((await post("email/confirm", { token })).status).toBe(400);
    expect(await (await get("account", cookie)).json()).toMatchObject({ email: "ana@correo.mx" });
  });

  test("cambiarlo pide la contraseña, y uno ajeno no se delata", async () => {
    await register("Dueña", "duena@correo.mx");
    const cookie = await register("Beto");
    expect((await post("email", { email: "beto@correo.mx", password: "otra" }, cookie)).status).toBe(401);
    expect((await post("email", { email: "no-es-correo", password: PASSWORD }, cookie)).status).toBe(400);
    expect((await post("email", { email: "beto@correo.mx", password: PASSWORD })).status).toBe(401);
    expect(mails).toHaveLength(0);

    const res = await post("email", { email: "duena@correo.mx", password: PASSWORD }, cookie);
    expect(await res.json()).toEqual({ ok: true });
    expect(mails[0]!.subject).toContain("ya tiene cuenta");
    expect(mails[0]!.text).not.toContain("#confirmar");
  });

  test("dos cuentas no pueden confirmar el mismo correo", async () => {
    const [a, b] = [await register("Primera"), await register("Segunda")];
    await post("email", { email: "x@correo.mx", password: PASSWORD }, a);
    await post("email", { email: "x@correo.mx", password: PASSWORD }, b);
    expect((await post("email/confirm", { token: tokenIn(mails[0]!) })).status).toBe(200);
    expect((await post("email/confirm", { token: tokenIn(mails[1]!) })).status).toBe(409);
  });
});

test("de dos cambios de contraseña simultáneos gana uno", async () => {
  const cookie = await register("Doble");
  const both = await Promise.all(["nueva-clave-larga-1", "nueva-clave-larga-2"]
    .map((next) => post("password", { current: PASSWORD, next }, cookie)));
  expect(both.filter((r) => r.ok)).toHaveLength(1);
  expect(await who(cookies(both.find((r) => r.ok)!)[0]!)).toBe("Doble");
});

describe("recuperar la contraseña", () => {
  test("cambia la contraseña, cierra las demás sesiones y el enlace muere", async () => {
    const old = await register("Olvido", "olvido@correo.mx");
    expect(await (await post("recover", { email: "OLVIDO@correo.mx" })).json()).toEqual({ ok: true });
    await until(() => mails.length === 1);
    const token = tokenIn(mails[0]!);

    expect((await post("reset", { token, password: "corta" })).status).toBe(400);
    const both = await Promise.all(["nueva-clave-larga-1", "nueva-clave-larga-2"].map((password) => post("reset", { token, password })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await who(old)).toBeUndefined();
    expect(await who(cookies(both.find((r) => r.ok)!)[0]!)).toBe("Olvido");
    expect((await post("login", { username: "Olvido", password: PASSWORD })).status).toBe(401);
  });

  test("con un correo desconocido contesta igual y no manda nada", async () => {
    const res = await post("recover", { email: "nadie@correo.mx" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 50));
    expect(mails).toHaveLength(0);
  });

  test("un enlace vencido no sirve, y no se puede llenar un buzón", async () => {
    await register("Vencido", "vencido@correo.mx");
    await post("recover", { email: "vencido@correo.mx" });
    await until(() => mails.length === 1);
    await env.DB.prepare("UPDATE auth_tokens SET expires_at = 1").run();
    expect((await post("reset", { token: tokenIn(mails[0]!), password: "nueva-clave-larga-1" })).status).toBe(400);

    const burst = await Promise.all(Array.from({ length: 12 }, () => post("recover", { email: "vencido@correo.mx" })));
    expect(burst.filter((r) => r.ok).length).toBeLessThan(5);
    expect(burst.some((r) => r.status === 429)).toBe(true);
  });
});

/** Ida y vuelta completa a un Google simulado. */
async function flow(sub: string, email: string | null, opts: { cookie?: string; link?: boolean; claims?: object; state?: string } = {}) {
  const start = await post("google", { link: opts.link, password: PASSWORD }, opts.cookie);
  expect(start.status).toBe(200);
  const q = new URL(((await start.json()) as { url: string }).url).searchParams;
  google = {
    iss: "https://accounts.google.com", aud: "cliente", exp: Date.now() / 1000 + 600, nonce: q.get("nonce"),
    sub, email, email_verified: email !== null, ...opts.claims,
  };
  const jar = [...cookies(start), opts.cookie].filter(Boolean).join("; ");
  const res = await get(`google/callback?code=c&state=${opts.state ?? q.get("state")}`, jar);
  expect(res.status).toBe(302);
  return { outcome: res.headers.get("location")!.split("=")[1], jar: cookies(res).join("; "), start, q };
}

describe("Google", () => {
  test("cuenta nueva: elige apodo, entra, y la siguiente vez entra directo", async () => {
    const first = await flow("g1", "nueva@gmail.com");
    expect(first.outcome).toBe("apodo");
    expect(first.start.headers.get("set-cookie")).toMatch(/^__Host-google=.*HttpOnly.*Secure/);
    expect(first.q.get("scope")).toBe("openid email");
    expect(tokenRequest.get("code_verifier")).toHaveLength(43);

    const res = await post("google/signup", { username: "Relámpago" }, first.jar);
    expect(res.status).toBe(200);
    expect((await post("google/signup", { username: "Otro" }, first.jar)).status).toBe(400);
    await until(() => mails.length === 1);
    expect(mails[0]).toMatchObject({ to: ["nueva@gmail.com"], subject: "Te damos la bienvenida a Caballos, Relámpago" });
    const cookie = cookies(res)[0]!;
    expect(await (await get("account", cookie)).json()).toEqual({ email: "nueva@gmail.com", google: true, hasPassword: false });

    const again = await flow("g1", "cambio@gmail.com");
    expect(again.outcome).toBe("ok");
    expect(await who(again.jar)).toBe("Relámpago");
  });

  test("rechaza state ajeno, audiencia ajena, nonce ajeno y token vencido", async () => {
    expect((await flow("g2", null, { state: "otro" })).outcome).toBe("error");
    for (const claims of [{ aud: "otro" }, { nonce: "otro" }, { exp: 1 }, { iss: "https://malo.test" }]) {
      expect((await flow("g2", null, { claims })).outcome).toBe("error");
    }
    expect((await get("google/callback?code=c&state=undefined")).headers.get("location")).toBe("/?cuenta=error");
  });

  test("no se mete a una cuenta por coincidir el correo; con sesión sí se conecta", async () => {
    const cookie = await register("Carla", "carla@gmail.com");
    expect((await flow("g3", "carla@gmail.com")).outcome).toBe("correo-en-uso");
    expect((await flow("g3", "carla@gmail.com", { cookie, link: true })).outcome).toBe("conectada");
    await until(() => mails.length === 1);
    expect(mails[0]).toMatchObject({ to: ["carla@gmail.com"], subject: "Conectaste Google a tu cuenta de Caballos" });
    expect(await who((await flow("g3", "carla@gmail.com")).jar)).toBe("Carla");

    const other = await register("Dario");
    expect((await flow("g3", "carla@gmail.com", { cookie: other, link: true })).outcome).toBe("google-en-uso");
    expect(mails).toHaveLength(1);
  });

  test("conectar pide la contraseña, y sin ella hace falta una sesión reciente", async () => {
    const cookie = await register("Elena");
    expect((await post("google", { link: true }, cookie)).status).toBe(400);
    expect((await post("google", { link: true, password: "otra" }, cookie)).status).toBe(401);

    const { jar } = await flow("g5", "solo@gmail.com");
    const only = cookies(await post("google/signup", { username: "SoloGoogle" }, jar))[0]!;
    await env.DB.prepare("UPDATE sessions SET created_at = created_at - 3600000").run();
    expect((await post("delete", { username: "SoloGoogle" }, only)).status).toBe(403);
    expect((await post("email", { email: "otro@correo.mx" }, only)).status).toBe(403);
    const fresh = (await flow("g5", "solo@gmail.com")).jar;
    expect((await post("delete", { username: "SoloGoogle" }, fresh)).status).toBe(200);
  });

  test("un correo que Google no administra no se guarda", async () => {
    const { jar } = await flow("g6", "alguien@otro-dominio.mx");
    const res = await post("google/signup", { username: "Externa" }, jar);
    expect(await (await get("account", cookies(res)[0]!)).json()).toMatchObject({ email: null });
  });

  test("un correo que Google no verificó no se guarda", async () => {
    const { jar } = await flow("g4", "sin@verificar.mx", { claims: { email_verified: false } });
    const res = await post("google/signup", { username: "Verif" }, jar);
    expect(await (await get("account", cookies(res)[0]!)).json()).toMatchObject({ email: null });
  });
});

test("borrar la cuenta quita lo personal y libera el usuario y el correo", async () => {
  const cookie = await register("Adiós", "adios@correo.mx");
  const id = (await one<{ id: string }>("SELECT id FROM users WHERE email = 'adios@correo.mx'"))!.id;
  await env.DB.prepare("INSERT INTO user_stats (user_id, races, updated_at) VALUES (?, 3, 0)").bind(id).run();
  expect((await post("delete", { username: "Adiós", password: "mala" }, cookie)).status).toBe(401);
  expect((await post("delete", { username: "Otra", password: PASSWORD }, cookie)).status).toBe(400);
  expect((await post("delete", { username: "adiós", password: PASSWORD }, cookie)).status).toBe(200);
  expect(await who(cookie)).toBeUndefined();
  expect(await one("SELECT username, email FROM users WHERE id = ?", id)).toEqual({ username: "Cuenta borrada", email: null });
  expect(await one("SELECT * FROM user_stats WHERE user_id = ?", id)).toBeNull();
  await register("Adiós", "adios@correo.mx");
});

test("sin llaves, la página no ofrece nada de esto y el registro ignora el correo", async () => {
  Object.assign(env, { GOOGLE_CLIENT_ID: "", RESEND_API_KEY: "" });
  expect(await (await get("me")).json()).toMatchObject({ methods: { google: false, email: false } });
  expect((await post("google")).status).toBe(503);
  expect((await post("recover", { email: "a@b.mx" })).status).toBe(503);
  expect((await post("register", { username: "Simple", password: PASSWORD, email: "a@b.mx" })).status).toBe(200);
  expect(mails).toHaveLength(0);
});

describe("avisos por correo", () => {
  test("bienvenida al registrarse, con el enlace para confirmar", async () => {
    await post("register", { username: "Nueva", password: PASSWORD, email: "nueva@correo.mx" });
    await until(() => mails.length === 1);
    expect(mails[0]!.subject).toBe("Te damos la bienvenida a Caballos, Nueva");
    const link = `${env.APP_ORIGIN}/#confirmar=${tokenIn(mails[0]!)}`;
    expect(mails[0]!.html).toContain(`href="${link}"`);
    expect(mails[0]!.html).toContain("Reto del día");
  });

  test("avisa de la contraseña nueva, al cambiarla y al recuperarla", async () => {
    const cookie = await register("Aviso", "aviso@correo.mx");
    expect((await post("password", { current: PASSWORD, next: "otra-clave-bien-larga" }, cookie)).status).toBe(200);
    await until(() => mails.length === 1);
    expect(mails.pop()).toMatchObject({ to: ["aviso@correo.mx"], subject: "Tu contraseña de Caballos cambió" });

    await post("recover", { email: "aviso@correo.mx" });
    await until(() => mails.length === 1);
    await post("reset", { token: tokenIn(mails.pop()!), password: "tercera-clave-larga" });
    await until(() => mails.length === 1);
    expect(mails[0]!.subject).toBe("Tu contraseña de Caballos cambió");
  });

  test("al cambiar de correo se avisa a la dirección anterior, sin decir la nueva", async () => {
    const cookie = await register("Mudanza", "viejo@correo.mx");
    await post("email", { email: "nuevo@correo.mx", password: PASSWORD }, cookie);
    await post("email/confirm", { token: tokenIn(mails.pop()!) });
    await until(() => mails.length === 1);
    expect(mails[0]!.to).toEqual(["viejo@correo.mx"]);
    expect(mails[0]!.html + mails[0]!.text).not.toContain("nuevo@correo.mx");
  });

  test("sin correo en la cuenta no se manda nada, y si Resend falla el cambio queda hecho", async () => {
    const plain = await register("Callada");
    await post("password", { current: PASSWORD, next: "otra-clave-bien-larga" }, plain);
    const cookie = await register("Caida", "caida@correo.mx");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.fn(async () => new Response("", { status: 500 }));
    vi.stubGlobal("fetch", send);
    const res = await post("password", { current: PASSWORD, next: "otra-clave-bien-larga" }, cookie);
    expect(res.status).toBe(200);
    expect(await who(cookies(res)[0]!)).toBe("Caida");
    await until(() => send.mock.calls.length === 1);
    expect(mails).toHaveLength(0);
  });

  test("pedir el correo que ya se tiene no manda nada", async () => {
    const cookie = await register("Misma", "misma@correo.mx");
    expect((await post("email", { email: "Misma@correo.mx", password: PASSWORD }, cookie)).status).toBe(400);
    expect(mails).toHaveLength(0);
  });
});

describe("desconectar Google", () => {
  test("sin contraseña no deja; con ella cierra las demás sesiones y avisa", async () => {
    const { jar } = await flow("u1", "suelta@gmail.com");
    const first = cookies(await post("google/signup", { username: "Suelta" }, jar))[0]!;
    await until(() => mails.length === 1);
    expect((await post("google/unlink", {}, first)).status).toBe(400);

    const created = await post("password", { next: PASSWORD }, first);
    expect(created.status).toBe(200);
    const cookie = cookies(created)[0]!;
    const other = (await flow("u1", "suelta@gmail.com")).jar;
    expect(await who(other)).toBe("Suelta");
    expect((await post("google/unlink", { password: "otra-cosa-larga" }, cookie)).status).toBe(401);

    const res = await post("google/unlink", { password: PASSWORD }, cookie);
    expect(res.status).toBe(200);
    expect(await who(other)).toBeUndefined();
    expect(await who(cookies(res)[0]!)).toBe("Suelta");
    expect(await (await get("account", cookies(res)[0]!)).json())
      .toEqual({ email: "suelta@gmail.com", google: false, hasPassword: true });
    await until(() => mails.some((m) => m.subject === "Desconectaste Google de tu cuenta de Caballos"));
    expect((await flow("u1", "suelta@gmail.com")).outcome).toBe("correo-en-uso");
    expect((await post("google/unlink", { password: PASSWORD }, cookies(res)[0]!)).status).toBe(400);
  });
});

test("dos desconexiones a la vez: gana una y su sesión sigue viva", async () => {
  const cookie = await register("Gemela");
  expect((await flow("u2", null, { cookie, link: true })).outcome).toBe("conectada");
  const both = await Promise.all([1, 2].map(() => post("google/unlink", { password: PASSWORD }, cookie)));
  const won = both.filter((r) => r.status === 200);
  expect(won).toHaveLength(1);
  expect(await who(cookies(won[0]!)[0]!)).toBe("Gemela");
});

describe("tope diario de correos", () => {
  const spent = (n: number) => env.DB.prepare(
    "INSERT OR REPLACE INTO auth_throttle (key, fails, window_start) VALUES (?, ?, ?)",
  ).bind(mailDayKey(), n, Date.now()).run();

  test("lo rutinario se detiene antes y lo de seguridad usa la reserva", async () => {
    const cookie = await register("Tope", "tope@correo.mx");
    await spent(DAILY_ROUTINE_MAX);
    expect((await post("email", { email: "tope2@correo.mx", password: PASSWORD }, cookie)).status).toBe(503);
    expect(mails).toHaveLength(0);
    expect((await post("recover", { email: "tope@correo.mx" })).status).toBe(200);
    await until(() => mails.length === 1);

    await spent(DAILY_MAX);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const link = tokenIn(mails[0]!);
    expect((await post("recover", { email: "tope@correo.mx" })).status).toBe(200);
    expect((await post("recover", { email: "nadie@correo.mx" })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 100));
    expect(mails).toHaveLength(1);
    // El enlace que sí llegó sigue sirviendo.
    expect((await post("reset", { token: link, password: "otra-clave-bien-larga" })).status).toBe(200);
  });

  test("una ráfaga no se pasa, y sin cupo el alta se hace igual", async () => {
    await spent(DAILY_ROUTINE_MAX - 1);
    const res = await Promise.all(["Uno1", "Dos2", "Tres3"].map((username) =>
      post("register", { username, password: PASSWORD, email: `${username.toLowerCase()}@correo.mx` })));
    expect(res.map((r) => r.status)).toEqual([200, 200, 200]);
    await until(() => mails.length === 1);
    await new Promise((r) => setTimeout(r, 100));
    expect(mails).toHaveLength(1);
  });
});
