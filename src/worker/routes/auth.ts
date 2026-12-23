import {
  normalizeEmail, normalizeUsername, validateEmail, validatePassword, validateUsername,
} from "../../shared/auth-validate";
import type { Env } from "../index";
import { emailEnabled, notifyUser } from "../lib/email";
import { passwordChangedMessage } from "../lib/email-messages";
import { fail, json, readBody } from "../lib/http";
import { dummyVerify, hashPassword, verifyPassword, PBKDF2_ITERATIONS } from "../lib/password";
import {
  createSession,
  destroySession,
  ensureGuestId,
  prepareSession,
  renewedCookie,
  type SessionUser,
} from "../lib/session";
import { checkThrottle, clearThrottle, clientIp, recordFailure } from "../lib/throttle";
import { track } from "../lib/metrics";
import { insertUser } from "../lib/users";
import { confirmOnRegister } from "./email";
import { googleEnabled } from "./google";

interface Credentials {
  username?: unknown;
  password?: unknown;
  /** Opcional: solo sirve para recuperar la cuenta. */
  email?: unknown;
  /** Nombre de quien invitó, tal cual venía en el enlace ?ref=. */
  ref?: unknown;
}

const throttleKeys = async (request: Request, usernameNorm: string) =>
  [`u:${usernameNorm}`, `ip:${await clientIp(request)}`];

const publicUser = (u: Pick<SessionUser, "id" | "username" | "role">) => ({ id: u.id, username: u.username, role: u.role });

export async function register(request: Request, env: Env, ctx: ExecutionContext) {
  const { username, password, email, ref }: Credentials = await readBody(request);

  const userCheck = validateUsername(username);
  if (!userCheck.ok) return fail(400, userCheck.error);
  const passCheck = validatePassword(password, username as string);
  if (!passCheck.ok) return fail(400, passCheck.error);
  const withEmail = emailEnabled(env) && typeof email === "string" && email.trim() !== "";
  if (withEmail) {
    const emailCheck = validateEmail(email);
    if (!emailCheck.ok) return fail(400, emailCheck.error);
  }

  const user = await insertUser(env, {
    username: username as string, password: await hashPassword(password as string), ref,
  });
  if (!user) return fail(409, "Ese nombre de usuario ya está en uso.");
  if (withEmail) ctx.waitUntil(confirmOnRegister(request, env, user, normalizeEmail(email as string)));

  const cookie = (await createSession(env, request, user.id, user.hash))!; // recién creada: el hash es este
  return json(
    { user: { id: user.id, username: user.username, role: "user" } },
    { headers: { "set-cookie": cookie } },
  );
}

export async function login(request: Request, env: Env) {
  const { username, password }: Credentials = await readBody(request);
  if (typeof username !== "string" || typeof password !== "string") {
    return fail(400, "Usuario y contraseña son obligatorios.");
  }

  const norm = normalizeUsername(username);
  const keys = await throttleKeys(request, norm);

  const throttle = await checkThrottle(env, keys);
  if (throttle.locked) {
    return fail(429, "Demasiados intentos fallidos. Prueba más tarde.", {
      retryAfter: throttle.retryAfterSeconds,
    });
  }

  const row = await env.DB.prepare(
    `SELECT id, username, role, flags, password_hash, password_salt, kdf_iterations,
            banned_until, deleted_at
       FROM users WHERE username_norm = ?`,
  )
    .bind(norm)
    .first<{
      id: string;
      username: string;
      role: string;
      flags: number;
      password_hash: ArrayBuffer;
      password_salt: ArrayBuffer;
      kdf_iterations: number;
      banned_until: number | null;
      deleted_at: number | null;
    }>();

  if (!row || row.deleted_at !== null) {
    // Mismo coste que un login real: sin esto el tiempo de respuesta revela
    // qué cuentas existen.
    await dummyVerify(password);
    await recordFailure(env, keys);
    return fail(401, "Usuario o contraseña incorrectos.");
  }

  let hash = new Uint8Array(row.password_hash);
  const ok = await verifyPassword(password, {
    hash,
    salt: new Uint8Array(row.password_salt),
    iterations: row.kdf_iterations,
  });

  if (!ok) {
    await recordFailure(env, keys);
    // Mismo mensaje que arriba: no distinguir "no existe" de "contraseña mala".
    return fail(401, "Usuario o contraseña incorrectos.");
  }

  if (row.banned_until !== null && row.banned_until > Date.now()) {
    return fail(403, "Esta cuenta está suspendida.");
  }

  await clearThrottle(env, keys[0]!);

  // Las iteraciones se guardan por fila, así que subir el parámetro rehashea
  // solo, en el siguiente login de cada usuario.
  if (row.kdf_iterations < PBKDF2_ITERATIONS) {
    const fresh = await hashPassword(password);
    // Condicionado al hash anterior: si no, revertiría un cambio de contraseña simultáneo.
    await env.DB.prepare(
      "UPDATE users SET password_hash = ?, password_salt = ?, kdf_iterations = ? WHERE id = ? AND password_hash = ?",
    )
      .bind(fresh.hash, fresh.salt, fresh.iterations, row.id, hash)
      .run();
    hash = new Uint8Array(fresh.hash);
  }

  await env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?")
    .bind(Date.now(), row.id)
    .run();

  track(env, "user_login");

  const cookie = await createSession(env, request, row.id, hash);
  if (!cookie) return fail(401, "Usuario o contraseña incorrectos.");
  return json({ user: publicUser(row) }, { headers: { "set-cookie": cookie } });
}

export async function logout(request: Request, env: Env) {
  const cookie = await destroySession(env, request);
  return json({ ok: true }, { headers: { "set-cookie": cookie } });
}

/** Quién soy. Devuelve el usuario, o una identidad de invitado si no hay sesión. */
export function me(request: Request, env: Env, user: SessionUser | null) {
  const methods = { google: googleEnabled(env), email: emailEnabled(env) };
  if (user) {
    const cookie = renewedCookie(request);
    return json(
      { user: publicUser(user), guest: false, methods },
      cookie ? { headers: { "set-cookie": cookie } } : undefined,
    );
  }

  const guest = ensureGuestId(request);
  return json(
    { user: null, guestId: guest.id, guest: true, methods },
    guest.setCookie ? { headers: { "set-cookie": guest.setCookie } } : undefined,
  );
}

/** Sin contraseña que pedir, se exige haber entrado con Google hace poco. */
const FRESH_SESSION_MS = 10 * 60 * 1000;

/**
 * Comprueba que sigue siendo su dueño antes de algo delicado, con el mismo
 * freno que el login. Devuelve el hash vigente de la contraseña, o la respuesta
 * con la que hay que rechazarlo.
 */
export async function confirmIdentity(
  request: Request, env: Env, user: SessionUser, password: unknown,
): Promise<Response | Uint8Array> {
  const row = await env.DB.prepare(
    "SELECT password_hash, password_salt, kdf_iterations, has_password FROM users WHERE id = ?",
  ).bind(user.id).first<{
    password_hash: ArrayBuffer; password_salt: ArrayBuffer; kdf_iterations: number; has_password: number;
  }>();
  if (!row) return fail(401, "Sesión no válida.");
  const hash = new Uint8Array(row.password_hash);
  if (row.has_password === 0) {
    return Date.now() - user.signedInAt < FRESH_SESSION_MS
      ? hash
      : fail(403, "Por seguridad, cierra sesión, vuelve a entrar con Google e intenta de nuevo.");
  }
  if (typeof password !== "string") return fail(400, "Falta la contraseña actual.");

  const keys = await throttleKeys(request, normalizeUsername(user.username));
  const throttle = await checkThrottle(env, keys);
  if (throttle.locked) {
    return fail(429, "Demasiados intentos fallidos. Prueba más tarde.", {
      retryAfter: throttle.retryAfterSeconds,
    });
  }
  const ok = await verifyPassword(password, {
    hash,
    salt: new Uint8Array(row.password_salt),
    iterations: row.kdf_iterations,
  });
  if (ok) return hash;
  await recordFailure(env, keys);
  return fail(401, "La contraseña actual no es correcta.");
}

export async function changePassword(request: Request, env: Env, ctx: ExecutionContext, user: SessionUser) {
  const body = await readBody(request);
  const check = validatePassword(body.next, user.username);
  if (!check.ok) return fail(400, check.error);
  const current = await confirmIdentity(request, env, user, body.current);
  if (current instanceof Response) return current;

  const fresh = await hashPassword(body.next as string);
  const session = await prepareSession(env, request, user.id, fresh.hash);

  // Cambiar la contraseña invalida toda sesión previa, incluida esta. Va en un
  // solo batch: a medias dejaría vivas las sesiones que se querían cerrar.
  // Con dos cambios a la vez gana uno solo: el otro ya no parte del hash vigente.
  const won = "EXISTS (SELECT 1 FROM users WHERE id = ?1 AND password_hash = ?2)";
  const [updated] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET password_hash = ?, password_salt = ?, kdf_iterations = ?, has_password = 1
        WHERE id = ? AND password_hash = ?`,
    ).bind(fresh.hash, fresh.salt, fresh.iterations, user.id, current),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND ${won}`).bind(user.id, fresh.hash),
    env.DB.prepare(`DELETE FROM auth_tokens WHERE user_id = ?1 AND ${won}`).bind(user.id, fresh.hash),
    session.insert,
  ]);
  if (!updated!.meta.changes) return fail(409, "La contraseña cambió mientras tanto. Vuelve a entrar.");

  notifyUser(env, ctx, user.id, passwordChangedMessage(env.APP_ORIGIN, user.username));
  return json({ ok: true }, { headers: { "set-cookie": session.cookie } });
}
