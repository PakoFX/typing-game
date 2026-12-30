import { decodeGhost, MAX_GHOST_BYTES } from "../../shared/ghost";
import { countKeys } from "../../shared/key-stats";
import { parseDevice } from "../../shared/protocol";
import { isUlid, secretUlid } from "../../shared/ids";
import { computeAccuracy, computeWpm } from "../../shared/wpm";
import type { Env } from "../index";
import { fail, json } from "../lib/http";
import { deviceStatsBatch } from "../lib/device-stats";
import { keyStatsBatch } from "../lib/key-stats";
import type { SessionUser } from "../lib/session";

/**
 * Modo solo y fantasmas.
 *
 * El solo no necesita Durable Object: es una frase, un fantasma y el resultado.
 * Por eso también es la vía más barata para validar el códec antes de que los
 * fantasmas aparezcan en multijugador.
 */

interface GhostRow {
  id: string;
  wpm: number;
  duration_ms: number;
  data: ArrayBuffer;
}

function replay(row: GhostRow) {
  const data = btoa(String.fromCharCode(...new Uint8Array(row.data)));
  return { id: row.id, wpm: row.wpm, durationMs: row.duration_ms, data };
}

/** El enlace da acceso a esa grabación, aunque sea privada o haya perdido el récord. */
export async function challenge(request: Request, env: Env) {
  const id = (new URL(request.url).searchParams.get("id") ?? "").toUpperCase();
  if (!isUlid(id)) return fail(400, "El enlace del reto no es válido.");
  const row = await env.DB.prepare(
    `SELECT g.id, g.wpm, g.duration_ms, g.data, p.id AS phrase_id, p.text, u.username
       FROM ghosts g JOIN phrases p ON p.id = g.phrase_id JOIN users u ON u.id = g.user_id
      WHERE g.id = ? AND u.deleted_at IS NULL`,
  ).bind(id).first<GhostRow & { phrase_id: string; text: string; username: string }>();
  if (!row) return fail(404, "Este reto ya no está disponible.");
  return json({
    phrase: { id: row.phrase_id, text: row.text },
    ghost: replay(row),
    username: row.username,
  });
}

/** GET /api/ghosts/pb?phrase=<id> — tu récord personal en esa frase. */
export async function personalBest(request: Request, env: Env, user: SessionUser | null) {
  if (!user) return json({ ghost: null, reason: "invitado" });

  const phraseId = new URL(request.url).searchParams.get("phrase");
  if (!phraseId) return fail(400, "falta_frase");

  const row = await env.DB.prepare(
    `SELECT id, wpm, accuracy, errors, duration_ms, data
       FROM ghosts WHERE user_id = ? AND phrase_id = ? AND is_pb = 1
      ORDER BY wpm DESC LIMIT 1`,
  ).bind(user.id, phraseId).first<GhostRow & { accuracy: number; errors: number }>();

  return json({ ghost: row ? { ...replay(row), accuracy: row.accuracy, errors: row.errors } : null });
}

/** GET /api/ghosts/records?phrase=<id> — récords de la frase. */
export async function phraseRecords(request: Request, env: Env) {
  const phraseId = new URL(request.url).searchParams.get("phrase");
  if (!phraseId) return fail(400, "falta_frase");

  const { results } = await env.DB.prepare(
    `SELECT u.username, g.wpm, g.accuracy, g.created_at
       FROM ghosts g JOIN users u ON u.id = g.user_id
      WHERE g.phrase_id = ? AND g.visibility = 'public' AND g.is_pb = 1
      ORDER BY g.wpm DESC LIMIT 10`,
  ).bind(phraseId).all();

  return json({ rows: results });
}

interface SoloBody {
  phraseId?: unknown;
  charsTyped?: unknown;
  charsTotal?: unknown;
  errors?: unknown;
  durationMs?: unknown;
  ghost?: unknown; // base64 del códec v1
  attemptId?: unknown;
  device?: unknown;
}

/**
 * POST /api/solo/result
 *
 * Aquí SÍ se confía en el cliente. Una carrera en solitario no tiene servidor
 * autoritativo —montar un Durable Object para una persona sería absurdo—, así
 * que el WPM es declarado. Por eso solo alimenta lo que es de uno mismo: sus
 * estadísticas y su fantasma. NUNCA una tabla pública, ni el ranked ni el Elo.
 */
export async function soloResult(request: Request, env: Env, user: SessionUser | null) {
  let body: SoloBody;
  try {
    body = (await request.json()) as SoloBody;
  } catch {
    return fail(400, "No se pudo leer el resultado.");
  }

  const phraseId = typeof body.phraseId === "string" ? body.phraseId : null;
  const charsTyped = Number(body.charsTyped);
  const charsTotal = Number(body.charsTotal);
  const errors = Number(body.errors);
  const durationMs = Number(body.durationMs);

  if (!phraseId || ![charsTyped, charsTotal, errors, durationMs].every(Number.isFinite)) {
    return fail(400, "Al resultado le faltan datos.");
  }

  const phrase = await env.DB.prepare("SELECT id, lang, difficulty, char_len, text FROM phrases WHERE id = ?")
    .bind(phraseId)
    .first<{ id: string; lang: string; difficulty: string; char_len: number; text: string }>();
  if (!phrase) return fail(404, "Esa frase ya no está disponible.");

  // Cotas de plausibilidad, no de seguridad.
  if (charsTyped > phrase.char_len || charsTyped < 0) return fail(400, "El resultado no cuadra con la frase.");
  if (durationMs < charsTyped * 20) return fail(400, "Ese tiempo es demasiado rápido para guardarse.");
  if (durationMs > 30 * 60 * 1000) return fail(400, "La carrera duró más de 30 minutos y no se guarda.");

  const finished = charsTyped >= phrase.char_len;
  const wpm = finished ? computeWpm(phrase.char_len, durationMs) : 0;
  const accuracy = computeAccuracy(charsTyped, errors);

  const ghost = finished ? readGhost(body.ghost, phrase.char_len, durationMs) : null;
  if (ghost === "invalido") return fail(400, "La grabación no cuadra con el resultado.");

  if (!user) return json({ saved: false, wpm, accuracy, ghostSaved: false, ghostId: null, reason: "invitado" });

  const now = Date.now();
  // Lo elige el cliente para que un reintento sea el mismo intento. Es también
  // el id del fantasma, así que sin él se genera uno difícil de adivinar.
  const attempt = isUlid(String(body.attemptId)) ? String(body.attemptId) : secretUlid(now);
  const isNew = "NOT EXISTS (SELECT 1 FROM solo_attempts WHERE id = ?)";
  const batch = [
    env.DB.prepare(
      `INSERT INTO user_stats (user_id, races, matches, wins, podiums, dnf, best_wpm,
                               sum_wpm, sum_accuracy, chars_typed, time_ms, updated_at)
       SELECT ?1, 1, 0, 0, 0, ?2, 0, ?3, ?4, ?5, ?6, ?7 WHERE NOT EXISTS (SELECT 1 FROM solo_attempts WHERE id = ?8)
       ON CONFLICT(user_id) DO UPDATE SET
         races        = user_stats.races + 1,
         dnf          = user_stats.dnf + ?2,
         sum_wpm      = user_stats.sum_wpm + ?3,
         sum_accuracy = user_stats.sum_accuracy + ?4,
         chars_typed  = user_stats.chars_typed + ?5,
         time_ms      = user_stats.time_ms + ?6,
         updated_at   = ?7`,
    ).bind(user.id, finished ? 0 : 1, wpm, accuracy, charsTyped, durationMs, now, attempt),
    // Sin récord: el tiempo de un solo lo declara el cliente.
    ...deviceStatsBatch(env.DB, user.id, parseDevice(body.device), { races: 1, wpm, accuracy },
      { sql: `SELECT 1 WHERE ${isNew}`, binds: [attempt] }),
  ];

  // El fantasma solo se guarda si mejora el récord: ux_ghost_pb lo garantiza.
  if (ghost) {
    const counts = countKeys(phrase.text, charsTyped, ghost.errors.map(([index]) => index));
    batch.push(...keyStatsBatch(env.DB, user.id, counts, { sql: `SELECT 1 WHERE ${isNew}`, binds: [attempt] }));
    batch.push(
      env.DB.prepare(
        `UPDATE ghosts SET is_pb = 0
          WHERE user_id = ? AND phrase_id = ? AND visibility = 'private' AND is_pb = 1 AND wpm < ?
            AND ${isNew}`,
      ).bind(user.id, phraseId, wpm, attempt),
      // Privado: `phraseRecords` solo enseña tiempos que midió el servidor.
      env.DB.prepare(
        `INSERT INTO ghosts (id, user_id, phrase_id, lang, difficulty, wpm, accuracy, errors,
                             duration_ms, data, byte_len, is_pb, visibility, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, 'private', ?12
          WHERE NOT EXISTS (
            SELECT 1 FROM ghosts
             WHERE user_id = ?2 AND phrase_id = ?3 AND visibility = 'private' AND is_pb = 1)
            AND NOT EXISTS (SELECT 1 FROM solo_attempts WHERE id = ?1)
         ON CONFLICT(id) DO NOTHING`,
      ).bind(
        attempt, user.id, phraseId, phrase.lang, phrase.difficulty,
        wpm, accuracy, errors, durationMs, ghost.bytes, ghost.bytes.byteLength, now,
      ),
    );
  }

  batch.push(
    env.DB.prepare("INSERT INTO solo_attempts (id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING")
      .bind(attempt, user.id, now),
    env.DB.prepare("SELECT id FROM ghosts WHERE id = ? AND user_id = ?").bind(attempt, user.id),
  );
  const saved = (await env.DB.batch<{ id: string }>(batch)).at(-1)!;
  const ghostId = saved.results[0]?.id ?? null;
  return json({ saved: true, wpm, accuracy, finished, ghostSaved: ghostId !== null, ghostId });
}

/** Decodifica el fantasma y comprueba que cuadre con el resultado declarado. */
function readGhost(raw: unknown, chars: number, durationMs: number) {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
    if (bytes.byteLength > MAX_GHOST_BYTES) return null; // demasiado largo: vale el resultado, sin fantasma
    const run = decodeGhost(bytes);
    const last = run.charTimes[run.charTimes.length - 1] ?? 0;
    return run.charTimes.length === chars && last <= durationMs + 1 ? { bytes, errors: run.errors } : "invalido";
  } catch {
    return "invalido";
  }
}
