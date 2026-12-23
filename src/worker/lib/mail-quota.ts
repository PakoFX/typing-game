import type { Env } from "../index";

/**
 * Tope diario de correos del juego. El límite de Resend es de toda la cuenta y
 * la comparten otros proyectos: el juego no puede gastarse su parte.
 */
export const DAILY_MAX = 30;
/** Los últimos se guardan para recuperar cuentas y avisar de cambios. */
export const DAILY_ROUTINE_MAX = 20;

export class MailQuotaError extends Error {
  constructor() {
    super("tope diario de correos");
  }
}

/** Vive en auth_throttle, que ya se purga cada día. El día es UTC. */
export const mailDayKey = (now = Date.now()) => `maildia:${new Date(now).toISOString().slice(0, 10)}`;

/** Aparta un envío, o lanza si ya no quedan. Sumar y comparar van en la misma sentencia. */
export async function spendDailyMail(env: Env, max: number): Promise<void> {
  const { meta } = await env.DB.prepare(
    `INSERT INTO auth_throttle (key, fails, window_start, locked_until) VALUES (?1, 1, ?2, NULL)
     ON CONFLICT(key) DO UPDATE SET fails = fails + 1 WHERE fails < ?3`,
  ).bind(mailDayKey(), Date.now(), max).run();
  if (!meta.changes) throw new MailQuotaError();
}

/** Si ya se acabó lo rutinario: se consulta antes de gastar el freno por dirección. */
export async function routineMailSpent(env: Env): Promise<boolean> {
  const row = await env.DB.prepare("SELECT fails FROM auth_throttle WHERE key = ?")
    .bind(mailDayKey()).first<{ fails: number }>();
  return (row?.fails ?? 0) >= DAILY_ROUTINE_MAX;
}
