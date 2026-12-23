import { ulid } from "../../shared/ids";
import type { Env } from "../index";
import { buildCookie, clearCookie, hostCookie, isSecure, readCookie, sha256Hex } from "./http";
import { newToken } from "./tokens";

export const SESSION_COOKIE = "sid";
export const GUEST_COOKIE = "gid";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
/** Solo se refresca la sesión si lleva más de esto sin tocarse. */
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

export interface SessionUser {
  id: string;
  username: string;
  role: string;
  flags: number;
  mount: string;
  hat: string;
  sessionId: string;
  /** Cuándo se inició esta sesión. */
  signedInAt: number;
}

/**
 * Prepara una sesión sin escribirla, para poder meterla en un batch con otros
 * cambios. Solo se inserta si la contraseña sigue siendo la que se comprobó.
 */
export async function prepareSession(
  env: Env,
  request: Request,
  userId: string,
  passwordHash: Uint8Array,
): Promise<{ insert: D1PreparedStatement; cookie: string }> {
  const token = newToken();
  const now = Date.now();
  const ua = request.headers.get("user-agent") ?? "";

  const insert = env.DB.prepare(
    `INSERT INTO sessions (id, user_id, created_at, expires_at, last_used_at, ua_hash, ip_cc)
     SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)`,
  )
    .bind(
      await sha256Hex(token),
      userId,
      now,
      now + SESSION_TTL_MS,
      now,
      (await sha256Hex(ua)).slice(0, 16),
      (request as { cf?: { country?: string } }).cf?.country ?? null,
      userId,
      passwordHash,
    );

  return { insert, cookie: sessionCookie(request, token) };
}

/** Null si la contraseña cambió mientras se comprobaba. */
export async function createSession(
  env: Env,
  request: Request,
  userId: string,
  passwordHash: Uint8Array,
): Promise<string | null> {
  const { insert, cookie } = await prepareSession(env, request, userId, passwordHash);
  const { meta } = await insert.run();
  return meta.changes > 0 ? cookie : null;
}

function sessionCookie(request: Request, token: string): string {
  return buildCookie(hostCookie(request, SESSION_COOKIE), token, {
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    secure: isSecure(request),
  });
}

/**
 * La sesión se renueva en D1 con el uso; la cookie tiene que alargarse a la par
 * o el navegador la tira a los 30 días aunque se juegue a diario.
 */
export function renewedCookie(request: Request): string | null {
  const token = readCookie(request, hostCookie(request, SESSION_COOKIE));
  return token ? sessionCookie(request, token) : null;
}

/**
 * Resuelve la sesión de la petición. Devuelve null si no hay, caducó, o el
 * usuario está borrado o baneado.
 */
export async function getSessionUser(
  env: Env,
  request: Request,
  ctx: ExecutionContext,
): Promise<SessionUser | null> {
  const token = readCookie(request, hostCookie(request, SESSION_COOKIE));
  if (!token) return null;

  const id = await sha256Hex(token);
  const now = Date.now();

  const row = await env.DB.prepare(
    `SELECT s.id AS sid, s.created_at, s.expires_at, s.last_used_at,
            u.id, u.username, u.role, u.flags, u.mount, u.hat, u.banned_until, u.deleted_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.id = ?`,
  )
    .bind(id)
    .first<{
      sid: string;
      created_at: number;
      expires_at: number;
      last_used_at: number;
      id: string;
      username: string;
      role: string;
      flags: number;
      mount: string;
      hat: string;
      banned_until: number | null;
      deleted_at: number | null;
    }>();

  if (!row) return null;
  if (row.expires_at <= now || row.deleted_at !== null) return null;
  if (row.banned_until !== null && row.banned_until > now) return null;

  // Expiración deslizante con freno de escritura: sin esto, cada petición de
  // una sesión activa sería un write a D1.
  if (now - row.last_used_at > REFRESH_AFTER_MS) {
    ctx.waitUntil(
      env.DB.prepare("UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE id = ?")
        .bind(now, now + SESSION_TTL_MS, row.sid)
        .run(),
    );
  }

  return {
    id: row.id, username: row.username, role: row.role, flags: row.flags, mount: row.mount, hat: row.hat,
    sessionId: row.sid, signedInAt: row.created_at,
  };
}

export async function destroySession(env: Env, request: Request): Promise<string> {
  const token = readCookie(request, hostCookie(request, SESSION_COOKIE));
  if (token) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256Hex(token)).run();
  }
  return clearCookie(hostCookie(request, SESSION_COOKIE), isSecure(request));
}

/**
 * Identidad de invitado: permite jugar sin cuenta. No da acceso a ranked, ni a
 * fantasmas, ni a leaderboards, así que no necesita respaldo en la base — solo
 * distingue jugadores dentro de una sala.
 */
export function ensureGuestId(request: Request): { id: string; setCookie?: string } {
  const existing = readCookie(request, hostCookie(request, GUEST_COOKIE));
  if (existing && /^[0-9A-Z]{26}$/.test(existing)) return { id: existing };

  const id = ulid();
  return {
    id,
    setCookie: buildCookie(hostCookie(request, GUEST_COOKIE), id, {
      maxAge: 365 * 24 * 60 * 60,
      secure: isSecure(request),
    }),
  };
}
