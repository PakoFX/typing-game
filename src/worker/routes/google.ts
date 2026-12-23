import { validateUsername } from "../../shared/auth-validate";
import type { Env } from "../index";
import { buildCookie, clearCookie, fail, hostCookie, isSecure, json, readBody, readCookie } from "../lib/http";
import { notify, notifyUser } from "../lib/email";
import { googleLinkedMessage, googleUnlinkedMessage, welcomeEmail } from "../lib/email-messages";
import { hashPassword } from "../lib/password";
import { track } from "../lib/metrics";
import { confirmIdentity } from "./auth";
import { createSession, prepareSession, type SessionUser } from "../lib/session";
import { findToken, issueToken, newToken } from "../lib/tokens";
import { insertUser, isUniqueError } from "../lib/users";

/**
 * Entrar con Google: OAuth con código, PKCE, state y nonce. Solo se pide el
 * identificador y el correo; el nombre y la foto ni se solicitan.
 */

export const googleEnabled = (env: Env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/** Lo que la página sabe explicar al volver. Viaja en ?cuenta=. */
type Outcome = "ok" | "apodo" | "conectada" | "cancelado" | "error" | "suspendida" | "correo-en-uso" | "google-en-uso";

const FLOW = "google";
const SIGNUP = "alta";

const redirectUri = (env: Env) => `${env.APP_ORIGIN}/api/auth/google/callback`;

/** POST /api/auth/google — devuelve a dónde ir. Con `link`, conecta la cuenta abierta. */
export async function googleStart(request: Request, env: Env, user: SessionUser | null) {
  if (!googleEnabled(env)) return fail(503, "Entrar con Google no está disponible por ahora.");
  const { link, password } = await readBody(request);
  if (link === true) {
    if (!user) return fail(401, "Necesitas iniciar sesión.");
    // Conectar es agregar otra llave a la cuenta: no basta con hallarla abierta.
    const proof = await confirmIdentity(request, env, user, password);
    if (proof instanceof Response) return proof;
  }

  const [state, verifier, nonce] = [newToken(), newToken(), newToken()];
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const url = new URL(env.SERVICES_BASE ? `${env.SERVICES_BASE}/authorize` : "https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(env),
    response_type: "code",
    scope: "openid email",
    state,
    nonce,
    code_challenge: base64Url(digest),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();

  const flow = [state, verifier, nonce, link === true ? user!.id : ""].join(".");
  return json({ url: url.toString() }, {
    headers: {
      "set-cookie": buildCookie(hostCookie(request, FLOW), flow, { maxAge: 600, secure: isSecure(request) }),
    },
  });
}

/** GET /api/auth/google/callback — Google manda aquí a la persona. */
export async function googleCallback(request: Request, env: Env, ctx: ExecutionContext, user: SessionUser | null) {
  const back = (outcome: Outcome, ...cookies: string[]) => {
    const headers = new Headers({ location: `/?cuenta=${outcome}`, "cache-control": "no-store" });
    for (const cookie of [clearCookie(hostCookie(request, FLOW), isSecure(request)), ...cookies]) {
      headers.append("set-cookie", cookie);
    }
    return new Response(null, { status: 302, headers });
  };

  const params = new URL(request.url).searchParams;
  const [state, verifier, nonce, linkTo] = (readCookie(request, hostCookie(request, FLOW)) ?? "").split(".");
  if (!googleEnabled(env) || !state || params.get("state") !== state) return back("error");
  if (params.get("error")) return back("cancelado");

  const identity = await exchange(env, params.get("code") ?? "", verifier!, nonce!, redirectUri(env));
  if (!identity) return back("error");

  if (linkTo) {
    if (user?.id !== linkTo) return back("error");
    const outcome = await linkAccount(env, user, identity);
    if (outcome === "conectada") {
      notifyUser(env, ctx, linkTo, googleLinkedMessage(env.APP_ORIGIN, user.username));
    }
    return back(outcome);
  }

  const row = await env.DB.prepare("SELECT id, password_hash, banned_until FROM users WHERE google_sub = ?")
    .bind(identity.sub).first<{ id: string; password_hash: ArrayBuffer; banned_until: number | null }>();
  if (row) {
    if ((row.banned_until ?? 0) > Date.now()) return back("suspendida");
    const cookie = await createSession(env, request, row.id, new Uint8Array(row.password_hash));
    if (!cookie) return back("error");
    await env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").bind(Date.now(), row.id).run();
    track(env, "user_login");
    return back("ok", cookie);
  }

  // No se conecta sola por coincidir el correo: antes hay que entrar a esa cuenta.
  if (identity.email && await env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(identity.email).first()) {
    return back("correo-en-uso");
  }

  // Cuenta nueva: falta que elija apodo. El suyo de Google nunca se usa.
  const token = await issueToken(env, "google", { googleSub: identity.sub, email: identity.email });
  return back("apodo", buildCookie(hostCookie(request, SIGNUP), token, { maxAge: 1800, secure: isSecure(request) }));
}

/** POST /api/auth/google/signup — termina el alta con el apodo elegido. */
export async function googleSignup(request: Request, env: Env, ctx: ExecutionContext) {
  const token = await findToken(env, "google", readCookie(request, hostCookie(request, SIGNUP)));
  if (!token) return fail(400, "El registro venció. Vuelve a entrar con Google.");
  const { username, ref } = await readBody(request);
  const check = validateUsername(username);
  if (!check.ok) return fail(400, check.error);

  let created;
  try {
    created = await insertUser(env, {
      username: username as string, password: null, email: token.email, googleSub: token.google_sub, ref,
    });
  } catch (err) {
    // Otra pestaña terminó antes, o ese correo se confirmó mientras tanto.
    if (isUniqueError(err)) return fail(409, "Esa cuenta de Google o su correo ya están en uso. Vuelve a entrar.");
    throw err;
  }
  if (!created) return fail(409, "Ese nombre de usuario ya está en uso.");

  await env.DB.prepare("DELETE FROM auth_tokens WHERE id = ?").bind(token.id).run();
  notify(env, ctx, token.email, welcomeEmail(env.APP_ORIGIN, created.username, null));
  const headers = new Headers();
  headers.append("set-cookie", (await createSession(env, request, created.id, created.hash))!);
  headers.append("set-cookie", clearCookie(hostCookie(request, SIGNUP), isSecure(request)));
  headers.set("cache-control", "no-store");
  return Response.json({ ok: true }, { headers });
}

/** POST /api/auth/google/unlink — quita Google y cierra las sesiones que se abrieron con él. */
export async function unlinkGoogle(request: Request, env: Env, ctx: ExecutionContext, user: SessionUser) {
  const row = await env.DB.prepare("SELECT google_sub, has_password FROM users WHERE id = ?")
    .bind(user.id).first<{ google_sub: string | null; has_password: number }>();
  if (!row?.google_sub) return fail(400, "Google no está conectado.");
  if (!row.has_password) return fail(400, "Primero crea una contraseña: sin ella ya no podrías entrar.");
  const { password } = await readBody(request);
  const current = await confirmIdentity(request, env, user, password);
  if (current instanceof Response) return current;

  // La misma contraseña con otro hash: toda sesión se abre contra el hash que
  // leyó, así que una entrada con Google a medias ya no llega a crearse.
  const fresh = await hashPassword(password as string);
  const session = await prepareSession(env, request, user.id, fresh.hash);
  const [updated] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET google_sub = NULL, password_hash = ?, password_salt = ?, kdf_iterations = ?
        WHERE id = ? AND google_sub = ? AND password_hash = ?`,
    ).bind(fresh.hash, fresh.salt, fresh.iterations, user.id, row.google_sub, current),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND password_hash = ?2)")
      .bind(user.id, fresh.hash),
    session.insert,
  ]);
  if (!updated!.meta.changes) return fail(409, "La cuenta cambió mientras tanto. Recarga la página.");
  notifyUser(env, ctx, user.id, googleUnlinkedMessage(env.APP_ORIGIN, user.username));
  return json({ ok: true }, { headers: { "set-cookie": session.cookie } });
}

async function linkAccount(env: Env, { id: userId, sessionId }: SessionUser, { sub, email }: Identity): Promise<Outcome> {
  try {
    const { meta } = await env.DB.prepare(
      // La sesión pudo cerrarse mientras Google contestaba.
      `UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL AND deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM sessions WHERE id = ?)`,
    ).bind(sub, userId, sessionId).run();
    if (!meta.changes) return "error";
  } catch (err) {
    if (isUniqueError(err)) return "google-en-uso";
    throw err;
  }
  // De paso sirve como correo de recuperación, si no había y nadie más lo usa.
  if (email) {
    await env.DB.prepare("UPDATE OR IGNORE users SET email = ? WHERE id = ? AND email IS NULL").bind(email, userId).run();
  }
  return "conectada";
}

interface Identity {
  sub: string;
  /** Null si Google no administra ese buzón. */
  email: string | null;
}

/**
 * Cambia el código por la identidad. El id_token llega directo de Google por
 * TLS, así que se comprueba su contenido y no hace falta verificar la firma.
 */
async function exchange(
  env: Env, code: string, verifier: string, nonce: string, redirect: string,
): Promise<Identity | null> {
  try {
    const res = await fetch(env.SERVICES_BASE ? `${env.SERVICES_BASE}/token` : "https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!,
        grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirect,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error("google token", res.status);
      return null;
    }
    const { id_token } = (await res.json()) as { id_token: string };
    const claims = JSON.parse(atob(id_token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))) as {
      iss?: string; aud?: string; exp?: number; nonce?: string; sub?: string; email?: string; email_verified?: boolean; hd?: string;
    };
    const valid = ["https://accounts.google.com", "accounts.google.com"].includes(claims.iss ?? "")
      && claims.aud === env.GOOGLE_CLIENT_ID
      && (claims.exp ?? 0) * 1000 > Date.now()
      && claims.nonce === nonce;
    if (!valid || !claims.sub) return null;
    // Solo si Google administra ese buzón. En otros dominios la verificación
    // puede ser vieja y el correo ya de otra persona: se confirma desde la ficha.
    const email = claims.email?.toLowerCase() ?? "";
    const owned = claims.email_verified === true && (/@(gmail|googlemail)\.com$/.test(email) || Boolean(claims.hd));
    return { sub: claims.sub, email: owned ? email : null };
  } catch (err) {
    console.error("google token", (err as Error).name);
    return null;
  }
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
