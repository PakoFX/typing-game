import type { RoomSettings } from "../../../shared/protocol";

export interface Phrase {
  id: string;
  text: string;
}

const SAMPLE_SIZE = 50;

/** Una al azar entre las menos usadas: reparte el desgaste sin escanear la tabla. */
export async function pickPhrase(
  db: D1Database,
  settings: Pick<RoomSettings, "lang" | "category" | "difficulty">,
): Promise<Phrase | null> {
  const { results } = await db
    .prepare(
      `SELECT id, text FROM phrases
        WHERE lang = ? AND category = ? AND difficulty = ? AND active = 1
        ORDER BY times_used ASC LIMIT ?`,
    )
    .bind(settings.lang, settings.category, settings.difficulty, SAMPLE_SIZE)
    .all<Phrase>();
  return results[Math.floor(Math.random() * results.length)] ?? null;
}

export async function countPhraseUse(db: D1Database, id: string): Promise<void> {
  await db.prepare("UPDATE phrases SET times_used = times_used + 1 WHERE id = ?").bind(id).run();
}
