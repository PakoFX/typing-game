import type { DailyBoard } from "../../shared/protocol";
import type { Env } from "../index";
import { json } from "../lib/http";
import { mexicoDay } from "../lib/daily";
import type { SessionUser } from "../lib/session";

const LIMIT = 25;

/** GET /api/daily — la tabla de hoy. No enseña la frase: se descubre corriendo. */
export async function dailyBoard(env: Env, user: SessionUser | null) {
  const day = mexicoDay();
  const board = env.DB.prepare(
    `SELECT u.username, d.finish_ms AS finishMs, d.wpm, d.accuracy, d.attempts
       FROM daily_results d JOIN users u ON u.id = d.user_id
      WHERE d.day = ? AND u.deleted_at IS NULL
      ORDER BY d.finish_ms, d.user_id LIMIT ?`,
  ).bind(day, LIMIT).all<DailyBoard["rows"][number]>();
  const mine = user && env.DB.prepare(
    `SELECT m.finish_ms AS finishMs, m.wpm, m.attempts,
            (SELECT COUNT(*) + 1 FROM daily_results o JOIN users u ON u.id = o.user_id
              WHERE u.deleted_at IS NULL AND o.day = m.day AND (o.finish_ms, o.user_id) < (m.finish_ms, m.user_id)) AS place
       FROM daily_results m WHERE m.day = ? AND m.user_id = ?`,
  ).bind(day, user.id).first<NonNullable<DailyBoard["mine"]>>();

  return json({ day, rows: (await board).results, mine: await mine } satisfies DailyBoard);
}
