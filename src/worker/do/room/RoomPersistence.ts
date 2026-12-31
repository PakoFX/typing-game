import {
  ghostBatch, matchEndBatch, matchInsert, roundCloseBatch, roundInsert,
  type GhostCandidate, type MatchEnd, type MatchStart, type Rating, type RoundPersist, type RoundStart,
} from "../persist";
import { inheritRatings } from "../../jobs/seasons";
import { DELETED_NAME } from "../../lib/users";
import type { RoomTimers } from "./RoomTimers";

/**
 * Lo que falta por escribir en D1. Son copias: nada aquí apunta al estado vivo
 * de la sala, que para cuando se escriba puede ir ya por la ronda siguiente.
 */
export type PersistJob =
  | { kind: "roundStart"; match: MatchStart | null; round: RoundStart }
  | { kind: "roundEnd"; round: RoundPersist; ghosts: GhostCandidate[]; now: number }
  | { kind: "matchEnd"; match: MatchEnd };

const KEY = "outbox";
const SAFETY_MS = 30_000;
const MAX_ATTEMPTS = 8;
const BASE_RETRY_MS = 2_000;
const MAX_RETRY_MS = 5 * 60_000;

/**
 * Bandeja de salida hacia D1. El juego nunca espera a la base: el trabajo se
 * guarda primero en el Durable Object y se escribe en orden, reintentando por
 * alarma. Cada batch es idempotente, así que repetir uno cuyo resultado se
 * desconoce es seguro.
 */
export class RoomPersistence {
  private jobs: PersistJob[] = [];
  private attempts = 0;
  /** Tras un fallo, no se vuelve a escribir antes de este momento. */
  private retryAt = 0;
  private draining: Promise<void> | null = null;

  constructor(
    private storage: DurableObjectStorage,
    private db: D1Database,
    private timers: RoomTimers,
  ) {}

  async load() {
    const saved = await this.storage.get<{ jobs: PersistJob[]; attempts: number; retryAt?: number }>(KEY);
    this.jobs = saved?.jobs ?? [];
    this.attempts = saved?.attempts ?? 0;
    this.retryAt = saved?.retryAt ?? 0;
  }

  get pending(): boolean {
    return this.jobs.length > 0;
  }

  async enqueue(...jobs: PersistJob[]) {
    this.jobs.push(...jobs);
    // Red de seguridad: si el objeto se reinicia antes de escribir, la alarma
    // retoma el trabajo. `run` la quita al terminar.
    await this.timers.set("persist", Math.max(this.retryAt, Date.now() + SAFETY_MS));
    await this.save();
  }

  /** Escribe todo lo pendiente. Las llamadas simultáneas comparten la misma pasada. */
  drain(): Promise<void> {
    this.draining ??= this.run().finally(() => {
      this.draining = null;
    });
    return this.draining;
  }

  private async run() {
    // Una ronda nueva no puede adelantar el reintento: agotaría los intentos.
    if (Date.now() < this.retryAt) return this.timers.set("persist", this.retryAt);
    while (this.jobs.length > 0) {
      try {
        await this.write(await withoutDeleted(this.db, this.jobs[0]!));
      } catch (err) {
        this.attempts += 1;
        console.error(`D1 falló (${this.jobs[0]!.kind}, intento ${this.attempts})`, err);
        if (this.attempts < MAX_ATTEMPTS) {
          this.retryAt = Date.now() + Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** (this.attempts - 1));
          await this.save();
          await this.timers.set("persist", this.retryAt);
          return;
        }
        // Un trabajo que nunca entra no puede bloquear a los que vienen detrás.
        console.error("se descarta un trabajo de D1", jobLabel(this.jobs[0]!));
      }
      this.jobs.shift();
      this.attempts = 0;
      this.retryAt = 0;
      await this.save();
    }
    await this.timers.clear("persist");
  }

  private async write(job: PersistJob) {
    switch (job.kind) {
      case "roundStart":
        await this.db.batch([
          ...(job.match ? [matchInsert(this.db, job.match)] : []),
          roundInsert(this.db, job.round),
        ]);
        return;
      case "roundEnd": {
        await this.db.batch(roundCloseBatch(this.db, job.round, job.now));
        for (const ghost of job.ghosts) {
          const stmts = ghostBatch(this.db, ghost, job.now);
          if (stmts.length > 0) await this.db.batch(stmts);
        }
        return;
      }
      case "matchEnd":
        await this.db.batch(matchEndBatch(this.db, job.match, await this.ratings(job.match)));
        return;
    }
  }

  /** Null si la partida no mueve Elo: no es ranked, o su temporada ya cerró. */
  private async ratings(match: MatchEnd): Promise<Map<string, Rating> | null> {
    if (!match.seasonId) return null;
    const season = await this.db.prepare("SELECT state FROM seasons WHERE id = ?")
      .bind(match.seasonId).first<{ state: string }>();
    if (season?.state !== "active") return null;

    const ids = match.players.map((p) => p.userId).filter((x): x is string => x !== null);
    if (ids.length < 2) return null;
    await inheritRatings(this.db, ids, match.now);
    const { results } = await this.db.prepare(
      `SELECT user_id, rating, placements_left FROM elo_ratings
        WHERE season_id = ? AND user_id IN (${ids.map(() => "?").join(",")})`,
    ).bind(match.seasonId, ...ids)
      .all<{ user_id: string; rating: number; placements_left: number }>();
    return new Map(results.map((r) => [r.user_id, { rating: r.rating, placementsLeft: r.placements_left }]));
  }

  private async save() {
    await this.storage.put(KEY, { jobs: this.jobs, attempts: this.attempts, retryAt: this.retryAt });
  }
}

/** Para los registros: sin apodos ni cuentas. */
function jobLabel(job: PersistJob): string {
  return `${job.kind} ${job.kind === "matchEnd" ? job.match.matchId : job.round.roundId}`;
}

/**
 * Quien borró su cuenta con una partida a medias no debe reaparecer cuando esa
 * partida se escriba: pasa a ser un rival sin nombre ni cuenta.
 */
async function withoutDeleted(db: D1Database, job: PersistJob): Promise<PersistJob> {
  if (job.kind === "roundStart") return job;
  const players = job.kind === "roundEnd" ? job.round.players : job.match.players;
  const ids = players.flatMap((p) => (p.userId ? [p.userId] : []));
  if (ids.length === 0) return job;
  const { results } = await db.prepare(
    "SELECT id FROM users WHERE deleted_at IS NOT NULL AND id IN (SELECT value FROM json_each(?))",
  ).bind(JSON.stringify(ids)).all<{ id: string }>();
  if (results.length === 0) return job;

  const deleted = new Set(results.map((r) => r.id));
  const slots = new Set(players.filter((p) => p.userId && deleted.has(p.userId)).map((p) => p.slot));
  const scrub = <T extends { slot: number; nickname: string }>(rows: T[]) =>
    rows.map((r) => (slots.has(r.slot) ? { ...r, nickname: DELETED_NAME, ...("userId" in r ? { userId: null } : {}) } : r));
  if (job.kind === "matchEnd") return { ...job, match: { ...job.match, players: scrub(job.match.players) } };
  return {
    ...job,
    ghosts: job.ghosts.filter((g) => !deleted.has(g.userId)),
    round: {
      ...job.round,
      players: scrub(job.round.players),
      results: scrub(job.round.results),
      keys: job.round.keys?.filter((k) => !deleted.has(k.userId)),
    },
  };
}
