import {
  computeEloDeltas, PLACEMENT_MATCHES, START_RATING, type EloPlayer, type EloResult,
} from "../../shared/elo";
import { encodeGhost, MAX_GHOST_BYTES, type GhostRun } from "../../shared/ghost";
import { ulid } from "../../shared/ids";
import type { RoomSettings, RoundResultView, StandingView } from "../../shared/protocol";
import type { Env } from "../index";

/**
 * Construcción de los batches que el Durable Object escribe en D1.
 *
 * Todo camino de escritura es UN solo `db.batch()`: D1 no tiene transacciones
 * interactivas, así que la atomicidad es la del batch. Y todo batch es
 * idempotente —guardado por un índice único o por un UPDATE condicional—
 * para que reintentarlo tras un fallo desconocido sea seguro.
 */

export interface PersistPlayer {
  slot: number;
  userId: string | null;
  nickname: string;
}

export interface MatchStart {
  matchId: string;
  roomCode: string;
  settings: RoomSettings;
  /** No nulo solo en ranked. */
  seasonId: string | null;
  playerCount: number;
  startedAt: number;
}

export interface RoundStart {
  roundId: string;
  matchId: string;
  roundNo: number;
  phraseId: string;
  startedAt: number;
}

export interface RoundPersist {
  roundId: string;
  charsTotal: number;
  results: RoundResultView[];
  players: PersistPlayer[];
}

/** Día UTC, la clave de la tabla rodante diaria. */
export function utcDay(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export function matchInsert(db: D1Database, m: MatchStart): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO matches (id, room_code, mode, life_mode, lang, category, difficulty,
                            time_limit_s, total_rounds, season_id, player_count, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
    )
    .bind(
      m.matchId, m.roomCode, m.seasonId ? "ranked" : "casual", m.settings.mode, m.settings.lang,
      m.settings.category, m.settings.difficulty, m.settings.timeLimitSeconds,
      m.settings.totalRounds, m.seasonId, m.playerCount, m.startedAt,
    );
}

export function roundInsert(db: D1Database, r: RoundStart): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO match_rounds (id, match_id, round_no, phrase_id, started_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
    )
    .bind(r.roundId, r.matchId, r.roundNo, r.phraseId, r.startedAt);
}

/**
 * Cierre de ronda. Cada incremento exige que la ronda siga sin puntuar, y la
 * marca `scored_at` se pone al FINAL del batch. Como el batch es atómico,
 * repetirlo no suma dos veces.
 */
export function roundCloseBatch(db: D1Database, r: RoundPersist, now: number): D1PreparedStatement[] {
  const byUser = new Map(r.players.map((p) => [p.slot, p.userId]));
  const day = utcDay(now);

  const stmts: D1PreparedStatement[] = [];

  for (const res of r.results) {
    const userId = byUser.get(res.slot) ?? null;

    stmts.push(
      db.prepare(
        `INSERT INTO round_results (round_id, slot, user_id, nickname, status, finish_rank,
                                    finish_seq, finish_ms, chars_typed, chars_total, errors,
                                    wpm, accuracy, points)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(round_id, slot) DO NOTHING`,
      ).bind(
        r.roundId, res.slot, userId, res.nickname, res.status, res.rank,
        null, res.finishMs, res.charsTyped, r.charsTotal, res.errors,
        res.wpm, res.accuracy, res.points,
      ),
    );

    // Los invitados juegan, pero no entran en estadísticas ni leaderboards.
    if (!userId) continue;

    stmts.push(
      db.prepare(
        `INSERT INTO user_stats (user_id, races, matches, wins, podiums, dnf, best_wpm,
                                 sum_wpm, sum_accuracy, chars_typed, time_ms, updated_at)
         SELECT ?1, 1, 0, 0, 0, ?2, ?3, ?3, ?4, ?5, ?6, ?7
          WHERE EXISTS (SELECT 1 FROM match_rounds WHERE id = ?8 AND scored_at IS NULL)
         ON CONFLICT(user_id) DO UPDATE SET
           races        = user_stats.races + 1,
           dnf          = user_stats.dnf + ?2,
           -- MAX incremental: nunca se recalcula el récord por escaneo.
           best_wpm     = MAX(user_stats.best_wpm, ?3),
           sum_wpm      = user_stats.sum_wpm + ?3,
           sum_accuracy = user_stats.sum_accuracy + ?4,
           chars_typed  = user_stats.chars_typed + ?5,
           time_ms      = user_stats.time_ms + ?6,
           updated_at   = ?7`,
      ).bind(
        userId,
        res.status === "finished" ? 0 : 1,
        res.wpm,
        res.accuracy,
        res.charsTyped,
        res.finishMs ?? 0,
        now,
        r.roundId,
      ),
    );

    if (res.status === "finished") {
      stmts.push(
        db.prepare(
          `INSERT INTO wpm_board_daily (day, user_id, nickname, best_wpm, races)
           SELECT ?1, ?2, ?3, ?4, 1
            WHERE EXISTS (SELECT 1 FROM match_rounds WHERE id = ?5 AND scored_at IS NULL)
           ON CONFLICT(day, user_id) DO UPDATE SET
             best_wpm = MAX(wpm_board_daily.best_wpm, ?4),
             nickname = ?3,
             races    = wpm_board_daily.races + 1`,
        ).bind(day, userId, res.nickname, res.wpm, r.roundId),
      );
    }
  }

  stmts.push(
    db.prepare("UPDATE match_rounds SET scored_at = ?1, ended_at = ?1 WHERE id = ?2 AND scored_at IS NULL")
      .bind(now, r.roundId),
  );
  return stmts;
}

export interface GhostCandidate {
  id: string;
  userId: string;
  phraseId: string;
  lang: string;
  difficulty: string;
  wpm: number;
  accuracy: number;
  errors: number;
  run: GhostRun;
}

/**
 * Un fantasma público por jugador y frase. El del modo solo va aparte y es
 * privado: nadie lo midió, así que no puede desplazar a uno que sí.
 *
 * Se guarda solo si supera al que ya había. `ux_ghost_pb` garantiza que no
 * puedan coexistir dos, así que primero se baja el viejo y luego se inserta.
 */
export function ghostBatch(db: D1Database, g: GhostCandidate, now: number): D1PreparedStatement[] {
  const bytes = encodeGhost(g.run);
  if (bytes.byteLength > MAX_GHOST_BYTES) return [];

  return [
    // Solo desmarca si el nuevo es mejor; si no, el INSERT de abajo no inserta.
    db.prepare(
      `UPDATE ghosts SET is_pb = 0
        WHERE user_id = ? AND phrase_id = ? AND visibility = 'public' AND is_pb = 1 AND wpm < ?`,
    ).bind(g.userId, g.phraseId, g.wpm),

    db.prepare(
      `INSERT INTO ghosts (id, user_id, phrase_id, lang, difficulty, wpm, accuracy, errors,
                           duration_ms, data, byte_len, is_pb, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, ?12
        WHERE NOT EXISTS (
          SELECT 1 FROM ghosts
           WHERE user_id = ?2 AND phrase_id = ?3 AND visibility = 'public' AND is_pb = 1
        )`,
    ).bind(
      g.id, g.userId, g.phraseId, g.lang, g.difficulty, g.wpm, g.accuracy,
      g.errors, g.run.durationMs, bytes, bytes.byteLength, now,
    ),
  ];
}

export interface Rating {
  rating: number;
  placementsLeft: number;
}

export interface MatchEnd {
  matchId: string;
  seasonId: string | null;
  standings: StandingView[];
  players: (PersistPlayer & { avgWpm: number })[];
  now: number;
}

/**
 * Fin de partida. Mismo principio que el cierre de ronda: todo exige que la
 * partida siga abierta, y `ended_at` se marca al final.
 *
 * `ratings` es el Elo actual por usuario, o null si la partida no lo mueve.
 */
export function matchEndBatch(
  db: D1Database,
  m: MatchEnd,
  ratings: Map<string, Rating> | null,
): D1PreparedStatement[] {
  const OPEN = "EXISTS (SELECT 1 FROM matches WHERE id = ?1 AND ended_at IS NULL)";
  // Se comprueba al escribir, no al leer: el cron puede cerrar la temporada en medio.
  const seasonOpen = (param: string) =>
    `EXISTS (SELECT 1 FROM seasons WHERE id = ${param} AND state = 'active')`;
  const bySlot = new Map(m.players.map((p) => [p.slot, p]));
  const elo = ratings ? eloResults(m, ratings) : new Map<number, EloResult>();
  const stmts: D1PreparedStatement[] = [];

  for (const s of m.standings) {
    const p = bySlot.get(s.slot);
    if (!p) continue;
    const e = elo.get(s.slot);
    const won = s.rank === 1 ? 1 : 0;
    const podium = s.rank <= 3 ? 1 : 0;

    if (e) {
      stmts.push(
        db.prepare(
          `INSERT INTO elo_history (id, season_id, user_id, match_id, before, after, delta, k_factor, created_at)
           SELECT ?2, ?3, ?4, ?1, ?5, ?6, ?7, ?8, ?9 WHERE ${OPEN} AND ${seasonOpen("?3")}`,
        ).bind(m.matchId, ulid(m.now), m.seasonId, e.userId, e.rating, e.after, e.delta, e.k, m.now),
        db.prepare(
          `INSERT INTO elo_ratings (season_id, user_id, rating, peak_rating, matches_played,
                                    wins, podiums, placements_left, updated_at)
           SELECT ?2, ?3, ?4, ?4, 1, ?5, ?6, ?7, ?8 WHERE ${OPEN} AND ${seasonOpen("?2")}
           ON CONFLICT(season_id, user_id) DO UPDATE SET
             -- Forma aditiva, no absoluta: dos partidas concurrentes componen
             -- en vez de pisarse.
             rating          = elo_ratings.rating + ?9,
             peak_rating     = MAX(elo_ratings.peak_rating, elo_ratings.rating + ?9),
             matches_played  = elo_ratings.matches_played + 1,
             wins            = elo_ratings.wins + ?5,
             podiums         = elo_ratings.podiums + ?6,
             placements_left = MAX(0, elo_ratings.placements_left - 1),
             updated_at      = ?8`,
        ).bind(
          m.matchId, m.seasonId, e.userId, e.after, won, podium,
          Math.max(0, e.placementsLeft - 1), m.now, e.delta,
        ),
      );
    }

    stmts.push(
      db.prepare(
        `INSERT INTO match_results (match_id, slot, user_id, nickname, final_rank,
                                    total_points, avg_wpm, elo_before, elo_after, elo_delta)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(match_id, slot) DO NOTHING`,
      ).bind(
        m.matchId, s.slot, p.userId, p.nickname, s.rank, s.totalPoints, p.avgWpm,
        e?.rating ?? null, e?.after ?? null, e?.delta ?? null,
      ),
    );

    if (p.userId) {
      stmts.push(
        db.prepare(
          `INSERT INTO user_stats (user_id, races, matches, wins, podiums, dnf, best_wpm,
                                   sum_wpm, sum_accuracy, chars_typed, time_ms, updated_at)
           SELECT ?2, 0, 1, ?3, ?4, 0, 0, 0, 0, 0, 0, ?5 WHERE ${OPEN}
           ON CONFLICT(user_id) DO UPDATE SET
             matches    = user_stats.matches + 1,
             wins       = user_stats.wins + ?3,
             podiums    = user_stats.podiums + ?4,
             updated_at = ?5`,
        ).bind(m.matchId, p.userId, won, podium, m.now),
      );
    }
  }

  if (elo.size > 0) {
    stmts.push(
      db.prepare(
        `UPDATE match_results SET elo_before = NULL, elo_after = NULL, elo_delta = NULL
          WHERE match_id = ?1 AND ${OPEN} AND NOT ${seasonOpen("?2")}`,
      ).bind(m.matchId, m.seasonId),
    );
  }
  stmts.push(
    db.prepare("UPDATE matches SET ended_at = ? WHERE id = ? AND ended_at IS NULL").bind(m.now, m.matchId),
  );
  return stmts;
}

/** Elo por slot. Los invitados no entran: sin cuenta no hay rating. */
function eloResults(m: MatchEnd, ratings: Map<string, Rating>): Map<number, EloResult> {
  const slotOf = new Map(m.players.flatMap((p) => (p.userId ? [[p.userId, p.slot] as const] : [])));
  const input: EloPlayer[] = m.standings.flatMap((s) => {
    const userId = m.players.find((p) => p.slot === s.slot)?.userId;
    if (!userId) return [];
    const { rating, placementsLeft } = ratings.get(userId)
      ?? { rating: START_RATING, placementsLeft: PLACEMENT_MATCHES };
    return [{ userId, rating, rank: s.rank, placementsLeft }];
  });
  return new Map(computeEloDeltas(input).map((e) => [slotOf.get(e.userId)!, e]));
}
