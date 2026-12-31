import { normalizeUsername } from "../../shared/auth-validate";
import type { Env } from "../index";
import { fail, json, readBody } from "../lib/http";
import { destroySession, type SessionUser } from "../lib/session";
import { noPassword } from "../lib/users";
import { confirmIdentity } from "./auth";

const PERSONAL_TABLES = [
  "sessions", "auth_tokens", "solo_attempts", "ghosts", "key_stats", "daily_results", "wpm_board_daily",
  "presence", "user_stats", "device_stats", "elo_ratings", "elo_history", "season_final_standings",
];

/** GET /api/auth/account — solo lo ve su dueño. */
export async function getAccount(env: Env, user: SessionUser) {
  const row = await env.DB.prepare(
    "SELECT email, google_sub IS NOT NULL AS google, has_password FROM users WHERE id = ?",
  ).bind(user.id).first<{ email: string | null; google: number; has_password: number }>();
  if (!row) return fail(401, "Sesión no válida.");
  return json({ email: row.email, google: row.google === 1, hasPassword: row.has_password === 1 });
}

/**
 * POST /api/auth/delete — borra lo personal y conserva la fila vacía: las
 * partidas de los demás siguen teniendo un rival, ya sin nombre.
 */
export async function deleteAccount(request: Request, env: Env, user: SessionUser) {
  const body = await readBody(request);
  if (typeof body.username !== "string" || normalizeUsername(body.username) !== normalizeUsername(user.username)) {
    return fail(400, "Escribe tu usuario para confirmar.");
  }
  const proof = await confirmIdentity(request, env, user, body.password);
  if (proof instanceof Response) return proof;

  const { hash, salt } = noPassword();
  const run = (sql: string) => env.DB.prepare(sql).bind(user.id);
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET username = 'Cuenta borrada', username_norm = 'borrada ' || id, email = NULL,
              google_sub = NULL, password_hash = ?, password_salt = ?, referred_by = NULL, deleted_at = ?
        WHERE id = ?`,
    ).bind(hash, salt, Date.now(), user.id),
    ...PERSONAL_TABLES.map((table) => run(`DELETE FROM ${table} WHERE user_id = ?`)),
    run("DELETE FROM friendships WHERE ? IN (low_id, high_id)"),
    run("DELETE FROM room_invites WHERE ? IN (from_id, to_id)"),
    run("UPDATE users SET referred_by = NULL WHERE referred_by = ?"),
    run("UPDATE round_results SET nickname = 'Cuenta borrada', user_id = NULL WHERE user_id = ?"),
    run("UPDATE match_results SET nickname = 'Cuenta borrada', user_id = NULL WHERE user_id = ?"),
  ]);
  return json({ ok: true }, { headers: { "set-cookie": await destroySession(env, request) } });
}
