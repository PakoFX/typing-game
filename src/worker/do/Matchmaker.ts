import { DurableObject } from "cloudflare:workers";
import { roomCode } from "../../shared/ids";
import type { QueueStatus } from "../../shared/protocol";
import type { Env } from "../index";
import { ensureSeason } from "../jobs/seasons";
import { ABSENT_MS, pairAt, pickGroup, type Waiting } from "./matchmaking";

const TICK_MS = 3_000;
/** Una partida de 3 rondas no dura más; pasado esto la asignación caduca sola. */
const MATCH_TTL_MS = 30 * 60_000;
/** Si nadie abre la sala, no se deja a sus jugadores atrapados en ella. */
const UNOPENED_TTL_MS = 60_000;

const isAlive = (m: Match, now: number) => now - m.at <= (m.opened ? MATCH_TTL_MS : UNOPENED_TTL_MS);

interface Match {
  code: string;
  seasonId: string;
  roster: string[];
  at: number;
  /** Alguien llegó a entrar en la sala. */
  opened: boolean;
}

/**
 * Cola de ranked. Un único Durable Object: la cola es un punto de
 * serialización por naturaleza, y para este tamaño de juego un solo hilo sobra.
 *
 * Recuerda cada partida hasta que su sala la libera. Eso hace dos cosas: solo
 * los emparejados pueden entrar a la sala, y nadie juega dos a la vez.
 */
export class Matchmaker extends DurableObject<Env> {
  private queue: Waiting[] = [];
  private matches: Match[] = [];

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<{ queue: Waiting[]; matches: Match[] }>("state");
      this.queue = saved?.queue ?? [];
      this.matches = saved?.matches ?? [];
    });
  }

  /** Entra en la cola, o devuelve la partida que ya tenga en curso. */
  async join(userId: string, rating: number, seasonId: string): Promise<QueueStatus> {
    const now = Date.now();
    const queued = this.queue.find((w) => w.userId === userId);
    if (queued) Object.assign(queued, { rating, seenAt: now });
    else if (!this.matchOf(userId, now)) {
      this.queue.push({ userId, rating, since: now, seenAt: now });
    }
    this.tryMatch(now, seasonId);
    await this.save();
    return this.view(userId, now);
  }

  /** Estado de quien espera. Consultarlo es también su señal de vida. */
  async status(userId: string): Promise<QueueStatus> {
    const now = Date.now();
    const me = this.queue.find((w) => w.userId === userId);
    if (me) {
      me.seenAt = now;
      await this.save();
    }
    return this.view(userId, now);
  }

  /** Sale de la cola. Una partida ya formada no se deshace. */
  async leave(userId: string): Promise<void> {
    this.queue = this.queue.filter((w) => w.userId !== userId);
    await this.save();
  }

  /** ¿Puede este usuario entrar a esta sala de ranked? */
  async authorize(userId: string, code: string): Promise<{ seasonId: string; roster: string[] } | null> {
    const match = this.matchOf(userId, Date.now());
    if (match?.code !== code) return null;
    match.opened = true;
    await this.save();
    return { seasonId: match.seasonId, roster: match.roster };
  }

  /** La sala terminó o se cerró. */
  async release(code: string): Promise<void> {
    this.matches = this.matches.filter((m) => m.code !== code);
    await this.save();
  }

  override async alarm() {
    // La activa ahora, no la de cuando entraron: puede haber cambiado en la espera.
    const seasonId = await ensureSeason(this.env);
    const now = Date.now();
    this.queue = this.queue.filter((w) => now - w.seenAt <= ABSENT_MS);
    this.matches = this.matches.filter((m) => isAlive(m, now));
    this.tryMatch(now, seasonId);
    await this.save();
  }

  private matchOf(userId: string, now: number): Match | undefined {
    return this.matches.find((m) => m.roster.includes(userId) && isAlive(m, now));
  }

  private tryMatch(now: number, seasonId: string) {
    const group = pickGroup(this.queue, now);
    if (!group) return;
    const roster = group.map((w) => w.userId);
    this.queue = this.queue.filter((w) => !roster.includes(w.userId));
    this.matches.push({ code: roomCode(), seasonId, roster, at: now, opened: false });
  }

  private view(userId: string, now: number): QueueStatus {
    const match = this.matchOf(userId, now);
    if (match) return { status: "matched", roomCode: match.code, waiting: 0, pairInMs: null };
    const queued = this.queue.some((w) => w.userId === userId);
    const pair = queued ? pairAt(this.queue) : null;
    return {
      status: queued ? "queued" : "idle", roomCode: null, waiting: this.queue.length,
      pairInMs: pair && Math.max(0, pair - now),
    };
  }

  private async save() {
    await this.ctx.storage.put("state", { queue: this.queue, matches: this.matches });
    // Con la cola vacía no hay nada que vigilar.
    if (this.queue.length === 0) await this.ctx.storage.deleteAlarm();
    else if ((await this.ctx.storage.getAlarm()) === null) {
      // Si antes se cumple la espera, se revisa en ese momento: hay un contador a la vista.
      const now = Date.now();
      const pair = pairAt(this.queue)!;
      await this.ctx.storage.setAlarm(pair > now ? Math.min(pair, now + TICK_MS) : now + TICK_MS);
    }
  }
}
