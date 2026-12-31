import { STALE_MS } from "../do/room/RoomDirectory";
import { START_RATING } from "../../shared/elo";
import { ulid } from "../../shared/ids";
import type { Env } from "../index";

const SEASON_DAYS = 30;
/** Usuarios por tanda del cierre. D1 no aguanta un UPDATE masivo en 30 s. */
const PAGE = 500;
/** `seasonCarryOver` de shared/elo.ts en SQL. Una prueba comprueba que coinciden. */
const CARRY_OVER_SQL =
  `MIN(2000, MAX(800, CAST(ROUND(${START_RATING} + (p.rating - ${START_RATING}) * 0.5) AS INTEGER)))`;

/**
 * Inserta una temporada activa si no hay ninguna. `ux_seasons_active` garantiza
 * que dos peticiones simultáneas no puedan crear dos.
 */
function insertSeason(env: Env, now: number): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO seasons (id, name, starts_at, ends_at, state)
     SELECT ?1, 'Temporada ' || (COUNT(*) + 1), ?2, ?3, 'active' FROM seasons WHERE true
     ON CONFLICT DO NOTHING`,
  ).bind(ulid(now), now, now + SEASON_DAYS * 86_400_000);
}

/** La temporada activa; la crea si hace falta. */
export async function ensureSeason(env: Env, now = Date.now()): Promise<string> {
  const find = () =>
    env.DB.prepare("SELECT id FROM seasons WHERE state = 'active' LIMIT 1").first<{ id: string }>();

  const active = await find();
  if (active) return active.id;
  await insertSeason(env, now).run();
  return (await find())!.id;
}

/**
 * Cierre de temporada, por tandas: cada invocación del cron procesa una página
 * y la siguiente continúa donde se quedó.
 *
 * La temporada nueva se abre en el mismo batch que cierra la vieja. Si se
 * abriera después, el arrastre de Elo no tendría a dónde escribir.
 */
export async function rolloverSeasons(env: Env, now = Date.now()): Promise<string> {
  await ensureSeason(env, now);
  await env.DB.batch([
    env.DB.prepare("UPDATE seasons SET state = 'rolling_over' WHERE state = 'active' AND ends_at < ?")
      .bind(now),
    insertSeason(env, now),
  ]);

  const rolling = await env.DB.prepare(
    "SELECT id, rollover_cursor FROM seasons WHERE state = 'rolling_over' ORDER BY starts_at LIMIT 1",
  ).first<{ id: string; rollover_cursor: string | null }>();
  if (!rolling) return "nada que cerrar";

  // El rating ya no cambia —una partida que acabe tarde no lo toca—, así que el
  // orden es estable entre tandas y el puesto es global, no de cada página.
  const done = Number(rolling.rollover_cursor ?? 0);
  const page = `SELECT user_id, rating, matches_played,
                       ROW_NUMBER() OVER (ORDER BY rating DESC, user_id) AS place
                  FROM elo_ratings WHERE season_id = ?1 AND placements_left = 0
                 ORDER BY place LIMIT ?2 OFFSET ?3`;

  const [found] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM (${page})`).bind(rolling.id, PAGE, done),
    env.DB.prepare(
      `INSERT INTO season_final_standings (season_id, user_id, rank, rating, matches)
       SELECT ?1, user_id, place, rating, matches_played FROM (${page}) WHERE true
       ON CONFLICT(season_id, user_id) DO NOTHING`,
    ).bind(rolling.id, PAGE, done),
    env.DB.prepare(
      `INSERT INTO elo_ratings (season_id, user_id, rating, peak_rating, placements_left, updated_at)
       SELECT s.id, p.user_id, ${CARRY_OVER_SQL}, ${CARRY_OVER_SQL}, 5, ?4
         FROM (${page}) p JOIN seasons s ON s.state = 'active' WHERE true
       ON CONFLICT(season_id, user_id) DO NOTHING`,
    ).bind(rolling.id, PAGE, done, now),
    // Si otra ejecución ya avanzó, repetir la página no cambia nada ni la salta.
    env.DB.prepare(
      "UPDATE seasons SET rollover_cursor = ? WHERE id = ? AND COALESCE(rollover_cursor, '0') = ?",
    ).bind(String(done + PAGE), rolling.id, String(done)),
  ]);

  const count = (found!.results[0] as { n: number }).n;
  if (count > 0) return `procesados ${count} jugadores de ${rolling.id}`;
  await env.DB.prepare("UPDATE seasons SET state = 'closed' WHERE id = ?").bind(rolling.id).run();
  return `temporada ${rolling.id} cerrada`;
}

/**
 * Adelanta el arrastre de Elo de quien juega antes de que el cron llegue a su
 * página. Sin esto empezaría en 1200 y perdería lo ganado la temporada anterior.
 */
export async function inheritRatings(db: D1Database, userIds: string[], now = Date.now()) {
  await db.prepare(
    `INSERT INTO elo_ratings (season_id, user_id, rating, peak_rating, placements_left, updated_at)
     SELECT s.id, p.user_id, ${CARRY_OVER_SQL}, ${CARRY_OVER_SQL}, 5, ?
       FROM seasons r
       JOIN elo_ratings p ON p.season_id = r.id AND p.placements_left = 0
       JOIN seasons s ON s.state = 'active'
      WHERE r.state = 'rolling_over' AND p.user_id IN (${userIds.map(() => "?").join(",")})
     ON CONFLICT(season_id, user_id) DO NOTHING`,
  ).bind(now, ...userIds).run();
}

/** Limpieza: sesiones caducadas y tablas diarias antiguas. */
export async function gc(env: Env, now = Date.now()): Promise<string> {
  const res = await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM solo_attempts WHERE created_at < ?").bind(now - 86_400_000),
    env.DB.prepare("DELETE FROM open_rooms WHERE updated_at < ?").bind(now - STALE_MS),
    env.DB.prepare("DELETE FROM room_load WHERE updated_at < ?").bind(now - STALE_MS),
    env.DB.prepare("DELETE FROM room_invites WHERE created_at < ?").bind(now - 3_600_000),
    env.DB.prepare("DELETE FROM presence WHERE seen_at < ?").bind(now - 3_600_000),
    env.DB.prepare("DELETE FROM auth_tokens WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM wpm_board_daily WHERE day < ?")
      .bind(new Date(now - 90 * 86_400_000).toISOString().slice(0, 10)),
    env.DB.prepare("DELETE FROM auth_throttle WHERE window_start < ?").bind(now - 86_400_000),
  ]);
  return `gc: ${res.map((r) => r.meta?.changes ?? 0).join("/")} filas`;
}
