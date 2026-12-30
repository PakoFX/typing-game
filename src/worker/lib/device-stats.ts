import type { Device } from "../../shared/protocol";

export interface DeviceGain {
  races?: number;
  wins?: number;
  podiums?: number;
  /** Solo si lo midió el servidor. */
  bestWpm?: number;
  wpm?: number;
  accuracy?: number;
}

/**
 * Suma a las cifras de ese dispositivo. `guard` es la misma condición que protege
 * a user_stats en el batch, para que un reintento no sume dos veces.
 */
export function deviceStatsBatch(
  db: D1Database, userId: string, device: Device | null | undefined, gain: DeviceGain,
  guard: { sql: string; binds: unknown[] },
): D1PreparedStatement[] {
  if (!device) return [];
  return [db.prepare(
    `INSERT INTO device_stats (user_id, device, races, wins, podiums, best_wpm, sum_wpm, sum_accuracy)
     SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (${guard.sql})
     ON CONFLICT(user_id, device) DO UPDATE SET
       races        = races + excluded.races,
       wins         = wins + excluded.wins,
       podiums      = podiums + excluded.podiums,
       best_wpm     = MAX(best_wpm, excluded.best_wpm),
       sum_wpm      = sum_wpm + excluded.sum_wpm,
       sum_accuracy = sum_accuracy + excluded.sum_accuracy`,
  ).bind(
    userId, device, gain.races ?? 0, gain.wins ?? 0, gain.podiums ?? 0,
    gain.bestWpm ?? 0, gain.wpm ?? 0, gain.accuracy ?? 0, ...guard.binds,
  )];
}
