/** Los ids de una pareja, en el orden en que se guardan. */
export const pairOf = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export async function areFriends(db: D1Database, a: string, b: string): Promise<boolean> {
  if (a === b) return false;
  const row = await db.prepare(
    "SELECT 1 FROM friendships WHERE low_id = ? AND high_id = ? AND accepted_at IS NOT NULL",
  ).bind(...pairOf(a, b)).first();
  return row !== null;
}

/** Subconsulta con los ids de los amigos de `?n`. */
export const friendIdsSql = (param: string) =>
  `SELECT CASE WHEN low_id = ${param} THEN high_id ELSE low_id END FROM friendships
    WHERE ${param} IN (low_id, high_id) AND accepted_at IS NOT NULL`;
