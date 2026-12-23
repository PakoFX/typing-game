import type { KeyCount } from "../../shared/key-stats";

/**
 * Parámetros en orden: usuario, conteos en JSON y después los valores de
 * guard.binds. guard.sql es una subconsulta interna con marcadores ? sin numerar.
 */
export function keyStatsBatch(
  db: D1Database,
  userId: string,
  counts: readonly KeyCount[],
  guard?: { sql: string; binds: unknown[] },
): D1PreparedStatement[] {
  if (!counts.length) return [];
  return [db.prepare(
    `INSERT INTO key_stats (user_id, ch, hits, misses)
     SELECT ?, json_extract(value, '$.ch'), json_extract(value, '$.hits'), json_extract(value, '$.misses')
       FROM json_each(?)
      WHERE ${guard ? `EXISTS (${guard.sql})` : "true"}
     ON CONFLICT(user_id, ch) DO UPDATE SET
       hits = hits + excluded.hits, misses = misses + excluded.misses`,
  ).bind(userId, JSON.stringify(counts), ...(guard?.binds ?? []))];
}
