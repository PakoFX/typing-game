import type { RoomSettings } from "../../shared/protocol";

/** El centro de México no cambia de horario desde 2022: siempre UTC-6. */
const MEXICO_OFFSET_MS = 6 * 3_600_000;
/** Días que deben pasar antes de repetir una frase. */
const NO_REPEAT_DAYS = 30;

export function mexicoDay(now = Date.now()): string {
  return new Date(now - MEXICO_OFFSET_MS).toISOString().slice(0, 10);
}

export interface DailyPhrase {
  day: string;
  id: string;
  text: string;
  category: string;
  difficulty: RoomSettings["difficulty"];
}

/** La frase de hoy. La primera petición del día la elige; las demás la leen. */
export async function dailyPhrase(db: D1Database, day = mexicoDay()): Promise<DailyPhrase | null> {
  const [, found] = await db.batch<DailyPhrase>([
    db.prepare(
      `INSERT INTO daily_challenges (day, phrase_id)
       SELECT ?1, p.id FROM phrases p
         LEFT JOIN (SELECT phrase_id, MAX(day) AS day FROM daily_challenges GROUP BY phrase_id) last
           ON last.phrase_id = p.id AND last.day > date(?1, ?2)
        WHERE p.lang = 'es' AND p.active = 1
          AND NOT EXISTS (SELECT 1 FROM daily_challenges WHERE day = ?1)
        -- Primero las no usadas en el plazo; si no queda ninguna, la más antigua.
        ORDER BY last.day IS NOT NULL, last.day, RANDOM() LIMIT 1
       ON CONFLICT(day) DO NOTHING`,
    ).bind(day, `-${NO_REPEAT_DAYS} days`),
    db.prepare(
      `SELECT d.day, p.id, p.text, p.topic AS category, p.difficulty FROM daily_challenges d
         JOIN phrases p ON p.id = d.phrase_id WHERE d.day = ?`,
    ).bind(day),
  ]);
  return found!.results[0] ?? null;
}
