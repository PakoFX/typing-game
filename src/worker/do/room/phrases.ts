import type { RoomSettings } from "../../../shared/protocol";

export interface Phrase {
  id: string;
  text: string;
}

const SAMPLE_SIZE = 50;
/** Cuántas recuerda una sala. */
export const RECENT_PHRASES = 50;

/**
 * Una al azar entre las menos usadas: reparte el desgaste sin escanear la tabla.
 * `recent` son las que ya salieron en la sala, en orden: no se repiten mientras
 * quede otra, y después vuelve la que salió hace más tiempo.
 */
export async function pickPhrase(
  db: D1Database,
  settings: Pick<RoomSettings, "lang" | "category" | "difficulty">,
  recent: readonly string[] = [],
): Promise<Phrase | null> {
  const { results } = await db
    .prepare(
      `SELECT id, text FROM phrases
        WHERE lang = ? AND category = ? AND difficulty = ? AND active = 1
        ORDER BY times_used ASC LIMIT ?`,
    )
    .bind(settings.lang, settings.category, settings.difficulty, SAMPLE_SIZE)
    .all<Phrase>();
  const fresh = results.filter((p) => !recent.includes(p.id));
  if (fresh.length > 0) return fresh[Math.floor(Math.random() * fresh.length)]!;
  return results.sort((a, b) => recent.lastIndexOf(a.id) - recent.lastIndexOf(b.id))[0] ?? null;
}

export async function countPhraseUse(db: D1Database, id: string): Promise<void> {
  await db.prepare("UPDATE phrases SET times_used = times_used + 1 WHERE id = ?").bind(id).run();
}
