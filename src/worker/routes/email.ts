import { normalizeEmail, validateEmail, validatePassword } from "../../shared/auth-validate";
import type { Env } from "../index";
import { emailEnabled, sendEmail } from "../lib/email";
import { fail, json, readBody, sha256Hex } from "../lib/http";
import { hashPassword } from "../lib/password";
import { prepareSession, type SessionUser } from "../lib/session";
import { clearThrottle, clientIp, spendAttempt } from "../lib/throttle";
import { findToken, issueToken } from "../lib/tokens";
import { isUniqueError } from "../lib/users";
import { confirmIdentity } from "./auth";

const EXPIRED = "El enlace ya se usó o venció. Pide otro.";

/** Freno por dirección y por red: que nadie use el juego para llenar un buzón ajeno. */
async function mailThrottled(request: Request, env: Env, email: string): Promise<Response | null> {
  const keys = [`mail:${(await sha256Hex(email)).slice(0, 32)}`, `mailip:${await clientIp(request)}`];
  const state = await spendAttempt(env, keys);
  return state.locked
    ? fail(429, "Ya mandamos varios correos. Espera unos minutos.", { retryAfter: state.retryAfterSeconds })
    : null;
}

/** Manda el enlace de confirmación. El correo no queda en la cuenta hasta que se abra. */
async function sendConfirmation(env: Env, user: { id: string; username: string }, email: string) {
  const owner = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
  if (owner) {
    // Se le avisa al buzón y no a quien lo pide: así no se revela que ya tiene cuenta.
    return sendEmail(env, {
      to: email,
      subject: "Este correo ya tiene cuenta en Caballos",
      lines: ["Alguien quiso usar este correo en otra cuenta de Caballos, pero ya está ligado a una."],
      action: { label: "Abrir Caballos", url: env.APP_ORIGIN },
    });
  }
  const token = await issueToken(env, "confirm", { userId: user.id, email });
  return sendEmail(env, {
    to: email,
    subject: "Confirma tu correo en Caballos",
    lines: [`Confirma este correo para poder recuperar la cuenta ${user.username}.`, "El enlace vence en 24 horas."],
    action: { label: "Confirmar correo", url: `${env.APP_ORIGIN}/#confirmar=${token}` },
  });
}

/** Correo opcional del registro. Un fallo aquí no tira el alta: se reintenta desde la ficha. */
export async function confirmOnRegister(
  request: Request, env: Env, user: { id: string; username: string }, email: string,
) {
  try {
    if (await mailThrottled(request, env, email)) return;
    await sendConfirmation(env, user, email);
  } catch (err) {
    console.error("correo de confirmación", err);
  }
}

/** POST /api/auth/email — agrega o cambia el correo de la cuenta. */
export async function setEmail(request: Request, env: Env, user: SessionUser) {
  if (!emailEnabled(env)) return fail(503, "El correo no está disponible por ahora.");
  const body = await readBody(request);
  const check = validateEmail(body.email);
  if (!check.ok) return fail(400, check.error);

  // Quien controla el correo controla la cuenta: una sesión abierta no basta para cambiarlo.
  const proof = await confirmIdentity(request, env, user, body.password);
  if (proof instanceof Response) return proof;

  const email = normalizeEmail(body.email as string);
  const throttled = await mailThrottled(request, env, email);
  if (throttled) return throttled;
  try {
    await sendConfirmation(env, user, email);
  } catch (err) {
    console.error("correo de confirmación", err);
    return fail(502, "No se pudo mandar el correo. Intenta más tarde.");
  }
  return json({ ok: true });
}

/** POST /api/auth/email/confirm — lo llama el botón de la página, no el enlace. */
export async function confirmEmail(request: Request, env: Env) {
  const token = await findToken(env, "confirm", (await readBody(request)).token);
  if (!token) return fail(400, EXPIRED);
  try {
    const [updated] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE users SET email = ?1 WHERE id = ?2 AND deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM auth_tokens WHERE id = ?3)`,
      ).bind(token.email, token.user_id, token.id),
      // También los de recuperación: apuntaban al correo anterior.
      env.DB.prepare(
        "DELETE FROM auth_tokens WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND email = ?2)",
      ).bind(token.user_id, token.email),
    ]);
    if (!updated!.meta.changes) return fail(400, EXPIRED);
  } catch (err) {
    if (isUniqueError(err)) return fail(409, "Ese correo ya está ligado a otra cuenta.");
    throw err;
  }
  return json({ ok: true });
}

/** POST /api/auth/recover — responde igual y en el mismo tiempo exista o no la cuenta. */
export async function requestReset(request: Request, env: Env, ctx: ExecutionContext) {
  if (!emailEnabled(env)) return fail(503, "El correo no está disponible por ahora.");
  const { email: raw } = await readBody(request);
  const check = validateEmail(raw);
  if (!check.ok) return fail(400, check.error);
  const email = normalizeEmail(raw as string);
  const throttled = await mailThrottled(request, env, email);
  if (throttled) return throttled;

  ctx.waitUntil((async () => {
    const user = await env.DB.prepare("SELECT id, username FROM users WHERE email = ? AND deleted_at IS NULL")
      .bind(email).first<{ id: string; username: string }>();
    if (!user) return;
    const token = await issueToken(env, "reset", { userId: user.id, email });
    await sendEmail(env, {
      to: email,
      subject: "Cambia tu contraseña de Caballos",
      lines: [
        `Pediste una contraseña nueva para la cuenta ${user.username}.`,
        "El enlace sirve una sola vez y vence en 30 minutos.",
      ],
      action: { label: "Elegir contraseña", url: `${env.APP_ORIGIN}/#restablecer=${token}` },
    });
  })().catch((err) => console.error("correo de recuperación", err)));
  return json({ ok: true });
}

/** POST /api/auth/reset — contraseña nueva con el enlace del correo. */
export async function resetPassword(request: Request, env: Env) {
  const body = await readBody(request);
  const token = await findToken(env, "reset", body.token);
  const user = token && await env.DB.prepare(
    "SELECT username, username_norm, banned_until FROM users WHERE id = ? AND email = ? AND deleted_at IS NULL",
  ).bind(token.user_id, token.email).first<{ username: string; username_norm: string; banned_until: number | null }>();
  if (!token || !user) return fail(400, EXPIRED);
  if ((user.banned_until ?? 0) > Date.now()) return fail(403, "Esta cuenta está suspendida.");

  const check = validatePassword(body.password, user.username);
  if (!check.ok) return fail(400, check.error);

  const fresh = await hashPassword(body.password as string);
  const session = await prepareSession(env, request, token.user_id!, fresh.hash);
  const [updated] = await env.DB.batch([
    // La condición es lo que hace que el enlace valga una sola vez.
    env.DB.prepare(
      `UPDATE users SET password_hash = ?, password_salt = ?, kdf_iterations = ?, has_password = 1
        WHERE id = ? AND EXISTS (SELECT 1 FROM auth_tokens WHERE id = ?)`,
    ).bind(fresh.hash, fresh.salt, fresh.iterations, token.user_id, token.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND EXISTS (SELECT 1 FROM auth_tokens WHERE id = ?)")
      .bind(token.user_id, token.id),
    env.DB.prepare(
      "DELETE FROM auth_tokens WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND password_hash = ?2)",
    ).bind(token.user_id, fresh.hash),
    session.insert,
  ]);
  if (!updated!.meta.changes) return fail(400, EXPIRED);
  await clearThrottle(env, `u:${user.username_norm}`);
  return json({ ok: true }, { headers: { "set-cookie": session.cookie } });
}
