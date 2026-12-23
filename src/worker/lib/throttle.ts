import type { Env } from "../index";
import { sha256Hex } from "./http";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_USER = 5;
/** Más holgado: detrás de una IP puede haber un salón entero. */
const MAX_FAILS_IP = 20;
/** Bloqueo exponencial desde el tope de fallos: 1, 2, 4, 8… minutos, hasta 1 hora. */
const BASE_LOCK_MS = 60 * 1000;
const MAX_LOCK_MS = 60 * 60 * 1000;

export interface ThrottleState {
  locked: boolean;
  retryAfterSeconds: number;
}

interface Row {
  key: string;
  locked_until: number | null;
}

function read(env: Env, keys: string[]) {
  const placeholders = keys.map(() => "?").join(",");
  return env.DB.prepare(`SELECT * FROM auth_throttle WHERE key IN (${placeholders})`)
    .bind(...keys)
    .all<Row>();
}

/**
 * Un cubo por usuario y otro por IP: solo por IP deja pasar el ataque
 * distribuido, y solo por usuario permite barrer cuentas desde una máquina.
 * Basta con que uno de los dos esté bloqueado.
 */
export async function checkThrottle(env: Env, keys: string[]): Promise<ThrottleState> {
  const now = Date.now();
  const { results } = await read(env, keys);

  const until = results.reduce((max, r) => Math.max(max, r.locked_until ?? 0), 0);
  return { locked: until > now, retryAfterSeconds: Math.max(0, Math.ceil((until - now) / 1000)) };
}

/**
 * Suma un fallo a cada cubo. Todo ocurre dentro del UPSERT: leer y escribir por
 * separado contaba como uno varios intentos simultáneos.
 */
export async function recordFailure(env: Env, keys: string[]): Promise<void> {
  const now = Date.now();
  await env.DB.batch(
    keys.map((key) =>
      env.DB.prepare(
        `INSERT INTO auth_throttle (key, fails, window_start, locked_until)
         VALUES (?1, 1, ?2, NULL)
         ON CONFLICT(key) DO UPDATE SET
           fails        = CASE WHEN ?2 - window_start > ?3 THEN 1 ELSE fails + 1 END,
           window_start = CASE WHEN ?2 - window_start > ?3 THEN ?2 ELSE window_start END,
           locked_until = CASE
             WHEN ?2 - window_start > ?3 THEN NULL
             WHEN fails + 1 >= ?4 THEN ?2 + MIN(?5 * (1 << MIN(fails + 1 - ?4, 10)), ?6)
             ELSE locked_until END`,
      ).bind(
        key, now, WINDOW_MS, /^(mail)?ip:/.test(key) ? MAX_FAILS_IP : MAX_FAILS_USER,
        BASE_LOCK_MS, MAX_LOCK_MS,
      ),
    ),
  );
}

/** Para lo que se frena por usarlo y no por fallar, como mandar correos. */
export async function spendAttempt(env: Env, keys: string[]): Promise<ThrottleState> {
  const before = await checkThrottle(env, keys);
  if (before.locked) return before;
  await recordFailure(env, keys);
  // Se vuelve a leer: de una ráfaga simultánea solo pasan las primeras.
  return checkThrottle(env, keys);
}

/** La IP nunca se guarda ni se compara en claro; solo su hash, como clave de cubo. */
export async function clientIp(request: Request): Promise<string> {
  return (await sha256Hex(request.headers.get("cf-connecting-ip") ?? "local")).slice(0, 32);
}

/**
 * Un login correcto limpia el cubo de ESA cuenta. El de la IP no: si no, bastaría
 * entrar a una cuenta propia para seguir probando contra las ajenas.
 */
export async function clearThrottle(env: Env, userKey: string): Promise<void> {
  await env.DB.prepare("DELETE FROM auth_throttle WHERE key = ?").bind(userKey).run();
}
