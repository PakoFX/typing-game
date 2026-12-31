import type { Env } from "../index";

/** El navegador pregunta cada 10 s; se escribe mucho menos para no gastar la base. */
const WRITE_EVERY_MS = 40_000;
export const ONLINE_MS = 75_000;
export const INVITE_MS = 10 * 60_000;
export const REINVITE_MS = 30_000;

/** Anota que la cuenta tiene el juego abierto. */
export async function markSeen(env: Env, userId: string, busy: boolean, now = Date.now()) {
  await env.DB.prepare(
    `INSERT INTO presence (user_id, seen_at, busy) VALUES (?1, ?2, ?3)
     ON CONFLICT(user_id) DO UPDATE SET seen_at = ?2, busy = ?3
       WHERE seen_at < ?2 - ${WRITE_EVERY_MS} OR busy <> ?3`,
  ).bind(userId, now, busy ? 1 : 0).run();
}
