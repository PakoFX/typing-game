import { CATEGORIES, MIX } from "../../../shared/phrase-key";
import type { RoomSettings } from "../../../shared/protocol";

export interface Phrase {
  id: string;
  text: string;
}

const SAMPLE_SIZE = 200;
/** Cuántas recuerda una sala. */
export const RECENT_PHRASES = 50;

/**
 * Una al azar entre las menos usadas: reparte el desgaste sin escanear la tabla.
 * `recent` son las que ya salieron, en orden: no se repiten mientras
 * quede otra, y después vuelve la que salió hace más tiempo.
 */
export async function pickPhrase(
  db: D1Database,
  settings: Pick<RoomSettings, "lang" | "category" | "difficulty">,
  recent: readonly string[] = [],
): Promise<Phrase | null> {
  // Primero el tema y luego la frase: así todos salen por igual, tengan las que tengan.
  const topic = settings.category === MIX ? CATEGORIES[Math.floor(Math.random() * CATEGORIES.length)] : settings.category;
  const { results } = await db
    .prepare(
      `SELECT id, text FROM phrases
        WHERE lang = ? AND topic = ? AND difficulty = ? AND active = 1
        ORDER BY times_used ASC LIMIT ?`,
    )
    .bind(settings.lang, topic, settings.difficulty, SAMPLE_SIZE)
    .all<Phrase>();
  const fresh = results.filter((p) => !recent.includes(p.id));
  if (fresh.length > 0) return fresh[Math.floor(Math.random() * fresh.length)]!;
  return results.sort((a, b) => recent.lastIndexOf(a.id) - recent.lastIndexOf(b.id))[0] ?? null;
}

/** Las que cada cuenta corrió hace poco en cualquier sala, de la más antigua a la más reciente. */
export async function phrasesSeenBy(db: D1Database, userIds: readonly string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const results = await db.batch<{ roundId: string; phraseId: string }>(userIds.map((id) => db
    .prepare(
      `SELECT r.round_id AS roundId, m.phrase_id AS phraseId
         FROM round_results r JOIN match_rounds m ON m.id = r.round_id
        WHERE r.user_id = ? ORDER BY r.round_id DESC LIMIT ?`,
    ).bind(id, RECENT_PHRASES)));
  // El id de la ronda es un ULID: ordenarlo es ordenar por fecha.
  return results.flatMap((r) => r.results).sort((a, b) => (a.roundId < b.roundId ? -1 : 1)).map((r) => r.phraseId);
}

export async function countPhraseUse(db: D1Database, id: string): Promise<void> {
  await db.prepare("UPDATE phrases SET times_used = times_used + 1 WHERE id = ?").bind(id).run();
}
