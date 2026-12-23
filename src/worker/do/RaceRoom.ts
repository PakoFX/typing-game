import { DurableObject } from "cloudflare:workers";
import { LIVES_BY_DIFFICULTY } from "../../shared/constants";
import { runFromKeystrokes } from "../../shared/ghost";
import { ulid } from "../../shared/ids";
import { parseClientMessage, type ClientMessage, type RoundEndView } from "../../shared/protocol";
import type { FinishStatus } from "../../shared/scoring";
import { sanitizeChat, sanitizeNickname } from "../../shared/text-normalize";
import { charsOf, type TypingConfig } from "../../shared/typing-rules";
import { computeWpm } from "../../shared/wpm";
import type { Env } from "../index";
import {
  createSlot, emptyRoom, ensureOwner, findSlot, isColorFree, ROUND_HARD_CAP_MS,
  sanitizeSettings, uniqueNickname,
} from "./room/lobby";
import { countPhraseUse, pickPhrase } from "./room/phrases";
import { RoomPersistence, type PersistJob } from "./room/RoomPersistence";
import { RoomSockets } from "./room/RoomSockets";
import { RoomTimers, type TimerKind } from "./room/RoomTimers";
import { averageWpm, isRoundOver, scoreRound } from "./room/round";
import type { RoomState, Slot } from "./room/types";
import { applyFrame, newRun, resetEpoch } from "./room/typing";
import { countdownView, playerViews, tickView, welcomeView } from "./room/views";

const COUNTDOWN_MS = 3500;
/** Cuánto se espera a un desconectado antes de darlo por perdido. */
const LOBBY_GRACE_MS = 45_000;
const RACE_GRACE_MS = 15_000;
/** Margen tras el PRIMERO en llegar: uno parado no puede retener a los demás. */
const FINISH_GRACE_MS = 30_000;
const IDLE_CLOSE_MS = 30 * 60 * 1000;
/** El tecleo se guarda como mucho una vez por segundo: cada escritura se factura. */
const SAVE_INTERVAL_MS = 1000;
/** Ranked: espera a que lleguen todos, pausa al estar completos y descanso entre rondas. */
const RANKED_ARRIVAL_MS = 30_000;
const RANKED_READY_MS = 4_000;
const RANKED_BREAK_MS = 10_000;

const ROUND_TIMERS: TimerKind[] = ["gun", "timeLimit", "hardCap", "finishGrace"];

/**
 * Una sala. Es la única dueña del estado y quien decide las transiciones de
 * fase; las reglas viven en ./room como funciones, y los recursos con ciclo de
 * vida propio (alarmas, sockets, escritura a D1) en sus clases.
 */
export class RaceRoom extends DurableObject<Env> {
  private room!: RoomState;
  private slots!: Slot[];
  private timers: RoomTimers;
  private sockets: RoomSockets;
  private persistence: RoomPersistence;

  /** Hay una ronda eligiendo frase: un segundo «iniciar» no debe crear otra. */
  private starting = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.timers = new RoomTimers(ctx.storage);
    this.sockets = new RoomSockets(ctx);
    this.persistence = new RoomPersistence(ctx.storage, env.DB, this.timers);

    // Nada atiende peticiones hasta que el estado está cargado.
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<{ room: RoomState; slots: Slot[] }>("state");
      this.room = saved?.room ?? emptyRoom(Date.now());
      this.slots = saved?.slots ?? [];
      await this.timers.load();
      await this.persistence.load();
    });
  }

  // ------------------------------------------------------------- conexión

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade") !== "websocket") {
      return Response.json({ error: "expected_websocket" }, { status: 426 });
    }

    const url = new URL(request.url);
    const who = {
      userId: request.headers.get("x-auth-user") || null,
      guestId: request.headers.get("x-auth-guest") || null,
    };
    // Lo sella el Worker con lo que emparejó el Matchmaker, nunca el cliente.
    const ranked = JSON.parse(request.headers.get("x-ranked") || "null") as RoomState["ranked"];

    if (!this.room.roomCode) {
      if (!ranked && url.searchParams.get("create") !== "1") {
        return Response.json({ error: "room_not_found" }, { status: 404 });
      }
      this.room.roomCode = url.searchParams.get("room") ?? "";
      this.room.ranked = ranked;
      await this.timers.set("idle", Date.now() + IDLE_CLOSE_MS);
      if (ranked) await this.timers.set("autoStart", Date.now() + RANKED_ARRIVAL_MS);
    }
    if (this.room.ranked && !(who.userId && this.room.ranked.roster.includes(who.userId))) {
      return Response.json({ error: "ranked_no_asignado" }, { status: 403 });
    }

    const slot = this.claimSlot(who, sanitizeNickname(request.headers.get("x-auth-name") ?? ""));
    if (!slot) return Response.json({ error: "room_full" }, { status: 409 });

    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.sockets.accept(server, slot);
    // Lo que tuviera en vuelo por la conexión anterior ya no vale.
    this.bumpEpoch(slot);
    ensureOwner(this.slots);
    if (this.room.ranked && this.room.phase === "lobby" && this.isRosterComplete()) {
      await this.timers.set("autoStart", Date.now() + RANKED_READY_MS);
    }
    await this.save();

    this.sockets.send(server, welcomeView(this.room, this.slots, slot));
    this.broadcastPlayers();
    return new Response(null, { status: 101, webSocket: client });
  }

  private claimSlot(who: { userId: string | null; guestId: string | null }, nickname: string): Slot | null {
    const existing = findSlot(this.slots, who);
    if (existing) {
      existing.connected = true;
      existing.disconnectedAt = null;
      existing.left = false;
      return existing;
    }
    if (this.room.phase !== "lobby" || this.starting) return null; // no se entra a mitad de partida
    const slot = createSlot(this.slots, who, nickname);
    if (slot) this.slots.push(slot);
    return slot;
  }

  private isRosterComplete(): boolean {
    const here = this.slots.filter((s) => !s.gone && s.connected).length;
    return here === this.room.ranked?.roster.length;
  }

  override async webSocketClose(ws: WebSocket, code = 1000) {
    // Hay que contestar el cierre: si no, el navegador se queda en CLOSING y
    // tarda en darse cuenta de que debe reconectarse.
    // Se devuelve su mismo código cuando es de aplicación; los reservados no se
    // pueden enviar.
    this.sockets.close(ws, code >= 3000 ? code : 1000, "");
    const slot = this.sockets.ownerOf(ws, this.slots);
    if (!slot || !slot.connected) return;
    slot.connected = false;
    slot.disconnectedAt = Date.now();
    await this.timers.set("grace", this.nextGrace());
    await this.save();
    this.broadcastPlayers();
  }

  override async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  // ------------------------------------------------------------- mensajes

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const slot = this.sockets.ownerOf(ws, this.slots);
    if (!slot || !this.sockets.allowMessage(ws, slot)) return;

    const msg = parseClientMessage(typeof raw === "string" ? raw : "");
    if (!msg) return;

    switch (msg.t) {
      case "ping":
        this.sockets.send(ws, { t: "pong", n: msg.n, tc: msg.tc, ts: Date.now() });
        return;
      case "keys":
        await this.handleKeys(slot, msg);
        return;
      case "chat":
        this.handleChat(slot, msg.text);
        return;
      case "start":
        // El mismo mensaje empieza el torneo y encadena rondas. En ranked las
        // rondas las inicia el servidor.
        if (slot.isOwner && !this.room.ranked) await this.startNextRound();
        return;
      case "leave":
        await this.handleLeave(slot);
        this.sockets.close(ws, 1000, "leave");
        return;
      default:
        await this.handleLobby(slot, msg);
    }
  }

  /** Cambios que solo valen antes de empezar. */
  private async handleLobby(
    slot: Slot,
    msg: Extract<ClientMessage, { t: "setName" | "setColor" | "ready" | "settings" }>,
  ) {
    if (this.room.phase !== "lobby" || this.starting) return;

    if (msg.t === "settings") {
      if (!slot.isOwner || this.room.ranked) return;
      this.room.settings = sanitizeSettings({ ...this.room.settings, ...msg.settings });
      await this.save();
      this.sockets.broadcast({ t: "settings", settings: this.room.settings });
      return;
    }

    if (msg.t === "setName") {
      slot.nickname = uniqueNickname(this.slots, sanitizeNickname(msg.name, slot.nickname), slot);
    } else if (msg.t === "setColor") {
      if (!isColorFree(this.slots, msg.color, slot)) return;
      slot.color = msg.color;
    } else {
      slot.isReady = msg.ready;
    }
    await this.save();
    this.broadcastPlayers();
  }

  private handleChat(slot: Slot, raw: string) {
    const text = sanitizeChat(raw);
    if (!text || !this.sockets.allowChat(slot)) return;
    this.sockets.broadcast({
      t: "chat", slot: slot.slot, nickname: slot.nickname, color: slot.color, text, ts: Date.now(),
    });
  }

  private async handleLeave(slot: Slot) {
    slot.connected = false;
    slot.disconnectedAt = null;
    if (this.room.phase === "lobby" && !this.starting) slot.gone = true;
    else slot.left = true;
    ensureOwner(this.slots);
    this.exitRace(slot, "dnf");
    await this.save();
    this.broadcastPlayers();
    await this.closeRoundIfOver();
  }

  private async handleKeys(slot: Slot, msg: Extract<ClientMessage, { t: "keys" }>) {
    const { run } = slot;
    if (!run || run.status !== null) return;
    if (msg.epoch !== slot.epoch) return; // iba en vuelo cuando se le corrigió

    const elapsed = Date.now() - (this.room.roundStartAt ?? Infinity);
    // La alarma de salida puede retrasarse; quien ya puede teclear no debe pagarlo.
    if (this.room.phase === "countdown" && elapsed >= 0) this.openGate();
    if (this.room.phase === "countdown") return this.correct(slot);
    if (this.room.phase !== "running") return;

    const applied = applyFrame(run, this.typingConfig(), msg, elapsed);
    if (run.typing.done) {
      if (run.typing.outcome === "finished") await this.finish(slot, elapsed);
      else this.exitRace(slot, "eliminated");
      await this.save();
    } else {
      if (!applied) this.correct(slot);
      this.scheduleSave();
    }
    this.sockets.scheduleTick(() => tickView(this.slots));
    await this.closeRoundIfOver();
  }

  /** Impone el estado oficial al cliente y descarta lo que tuviera en vuelo. */
  private correct(slot: Slot) {
    this.bumpEpoch(slot);
    this.sockets.sendTo(slot, { t: "correction", epoch: slot.epoch, typing: slot.run!.typing });
  }

  private bumpEpoch(slot: Slot) {
    slot.epoch += 1;
    if (slot.run) resetEpoch(slot.run);
  }

  private typingConfig(): TypingConfig {
    return { text: this.room.text ?? "", mode: this.room.settings.mode, lives: this.room.lives };
  }

  // ------------------------------------------------------------- rondas

  private async startNextRound() {
    const { phase } = this.room;
    if (this.starting || (phase !== "lobby" && phase !== "intermission")) return;
    this.starting = true;
    try {
      const phrase = await pickPhrase(this.env.DB, this.room.settings);
      if (phrase) {
        await this.startRound(phrase);
        await this.closeRoundIfOver(); // todos se habían ido ya
      }
      else this.sockets.broadcast({ t: "error", code: "no_phrases", message: "No hay frases disponibles." });
    } catch (err) {
      console.error("no se pudo iniciar la ronda", err);
      this.sockets.broadcast({
        t: "error", code: "start_failed", message: "No se pudo iniciar la ronda. Inténtalo otra vez.",
      });
      if (this.room.ranked) await this.timers.set("autoStart", Date.now() + RANKED_BREAK_MS);
    } finally {
      this.starting = false;
    }
  }

  private async startRound(phrase: { id: string; text: string }) {
    this.slots = this.slots.filter((s) => !s.gone);
    if (this.slots.length === 0) return;

    const { room } = this;
    const now = Date.now();
    const startAt = now + COUNTDOWN_MS;
    const isFirst = room.phase === "lobby";

    room.round += 1;
    room.seq = 0;
    room.phase = "countdown";
    room.roundStartAt = startAt;
    room.phraseId = phrase.id;
    room.text = phrase.text;
    room.lives = LIVES_BY_DIFFICULTY[room.settings.difficulty] ?? 3;
    room.matchId ??= ulid(now);
    room.roundId = ulid(now);

    for (const slot of this.slots) {
      slot.run = newRun(this.typingConfig());
      slot.isReady = false;
      this.bumpEpoch(slot);
      if (slot.left) this.exitRace(slot, "dnf"); // conserva sus puntos, pero no se le espera
    }

    await this.persistence.enqueue({
      kind: "roundStart",
      match: isFirst
        ? {
            matchId: room.matchId, roomCode: room.roomCode, settings: room.settings,
            seasonId: room.ranked?.seasonId ?? null, playerCount: this.slots.length, startedAt: now,
          }
        : null,
      round: {
        roundId: room.roundId, matchId: room.matchId, roundNo: room.round,
        phraseId: phrase.id, startedAt: startAt,
      },
    });
    await this.timers.clear(...ROUND_TIMERS, "autoStart");
    await this.timers.set("gun", startAt);
    await this.timers.set("hardCap", startAt + ROUND_HARD_CAP_MS);
    if (room.settings.timeLimitSeconds > 0) {
      await this.timers.set("timeLimit", startAt + room.settings.timeLimitSeconds * 1000);
    }
    await this.save();

    for (const slot of this.slots) this.sockets.sendTo(slot, countdownView(room, slot));

    // Fuera del camino caliente: la cuenta atrás no espera a D1.
    this.ctx.waitUntil(this.flush());
    this.ctx.waitUntil(countPhraseUse(this.env.DB, phrase.id).catch(() => {}));
  }

  private openGate() {
    this.room.phase = "running";
    this.scheduleSave();
    // Sin este tick, quien no teclea nunca se entera de que la ronda empezó.
    this.sockets.scheduleTick(() => tickView(this.slots));
  }

  /** El sello de llegada lo pone el servidor, con SU reloj, para todos por igual. */
  private async finish(slot: Slot, elapsed: number) {
    const run = slot.run!;
    run.status = "finished";
    run.finishSeq = ++this.room.seq;
    run.finishMs = Math.max(0, elapsed);

    const arrived = this.slots.filter((s) => s.run?.status === "finished").length;
    if (arrived === 1) await this.timers.set("finishGrace", Date.now() + FINISH_GRACE_MS);

    this.sockets.broadcast({
      t: "finished",
      slot: slot.slot,
      rank: arrived,
      finishMs: run.finishMs,
      wpm: computeWpm(charsOf(this.room.text ?? "").length, run.finishMs),
    });
  }

  private exitRace(slot: Slot, status: FinishStatus) {
    const racing = this.room.phase === "countdown" || this.room.phase === "running";
    if (!racing || !slot.run || slot.run.status !== null) return;
    slot.run.status = status;
    slot.run.exitSeq = ++this.room.seq;
  }

  private async closeRoundIfOver() {
    if (isRoundOver(this.slots)) await this.closeRound();
  }

  /**
   * Cierra y puntúa. La fase cambia ANTES de cualquier await: es lo que impide
   * que una segunda llamada puntúe la misma ronda otra vez.
   */
  private async closeRound() {
    const { room } = this;
    if (room.phase !== "running" && room.phase !== "countdown") return;
    room.phase = "scoring";

    const end = scoreRound(room, this.slots);
    room.lastRound = end;
    room.phase = end.hasNextRound ? "intermission" : "ended";

    await this.persistence.enqueue(...this.closingJobs(end));
    await this.timers.clear(...ROUND_TIMERS);
    if (room.ranked && end.hasNextRound) {
      await this.timers.set("autoStart", Date.now() + RANKED_BREAK_MS);
    }
    await this.save();

    this.sockets.broadcast({ t: "roundEnd", ...end });
    this.ctx.waitUntil(this.flush());
  }

  /** Copia de todo lo que D1 necesita, antes de que otra ronda lo pise. */
  private closingJobs(end: RoundEndView): PersistJob[] {
    const { room } = this;
    const now = Date.now();
    const racers = this.slots.filter((s) => s.run !== null);
    const players = racers.map((s) => ({ slot: s.slot, userId: s.userId, nickname: s.nickname }));

    const ghosts = racers.flatMap((s) => {
      const result = end.results.find((r) => r.slot === s.slot);
      if (!s.userId || result?.status !== "finished") return [];
      return [{
        id: ulid(now),
        userId: s.userId,
        phraseId: room.phraseId!,
        lang: room.settings.lang,
        difficulty: room.settings.difficulty,
        wpm: result.wpm,
        accuracy: result.accuracy,
        errors: result.errors,
        run: runFromKeystrokes(s.run!.charTimes, s.run!.errorLog),
      }];
    });

    const jobs: PersistJob[] = [{
      kind: "roundEnd",
      now,
      ghosts,
      round: {
        roundId: room.roundId!, charsTotal: charsOf(room.text ?? "").length,
        results: end.results, players,
      },
    }];
    if (!end.hasNextRound) {
      jobs.push({
        kind: "matchEnd",
        match: {
          matchId: room.matchId!,
          seasonId: room.ranked?.seasonId ?? null,
          standings: end.standings,
          players: racers.map((s, i) => ({ ...players[i]!, avgWpm: averageWpm(s) })),
          now,
        },
      });
    }
    return jobs;
  }

  /**
   * Escribe lo pendiente. Los jugadores de ranked solo vuelven a la cola cuando
   * su Elo ya está guardado: si no, la partida siguiente partiría del anterior.
   */
  private async flush() {
    await this.persistence.drain();
    if (this.room.phase === "ended" && !this.persistence.pending) this.releaseRanked();
  }

  private releaseRanked() {
    if (!this.room.ranked) return;
    const mm = this.env.MATCHMAKER.get(this.env.MATCHMAKER.idFromName("ranked:v1"));
    this.ctx.waitUntil(
      Promise.resolve(mm.release(this.room.roomCode)).catch((err) => console.error("release falló", err)),
    );
  }

  // ------------------------------------------------------------- alarmas

  override async alarm() {
    let kind: TimerKind | undefined;
    while ((kind = await this.timers.takeNext(Date.now()))) await this.onTimer(kind);
  }

  private async onTimer(kind: TimerKind) {
    switch (kind) {
      case "gun":
        if (this.room.phase === "countdown") this.openGate();
        return;
      case "timeLimit":
      case "hardCap":
      case "finishGrace":
        return this.closeRound();
      case "grace":
        return this.reapDisconnected();
      case "autoStart":
        return this.autoStart();
      case "persist":
        return this.flush();
      case "idle":
        return this.closeIfIdle();
    }
  }

  private graceEnd(slot: Slot): number {
    const wait = this.room.phase === "lobby" ? LOBBY_GRACE_MS : RACE_GRACE_MS;
    return slot.disconnectedAt! + wait;
  }

  private nextGrace(): number {
    const waiting = this.slots.filter((s) => s.disconnectedAt !== null && !s.gone && !s.left);
    return Math.min(...waiting.map((s) => this.graceEnd(s)));
  }

  private async reapDisconnected() {
    const now = Date.now();
    for (const slot of this.slots) {
      if (slot.disconnectedAt === null || slot.gone || slot.left) continue;
      if (now < this.graceEnd(slot)) continue;
      if (this.room.phase === "lobby") slot.gone = true;
      else slot.left = true;
      this.exitRace(slot, "disconnected");
    }
    ensureOwner(this.slots);

    const next = this.nextGrace();
    if (Number.isFinite(next)) await this.timers.set("grace", next);
    await this.save();
    this.broadcastPlayers();
    await this.closeRoundIfOver();
  }

  /** Ranked: nadie tiene que pulsar «iniciar», así que nadie puede bloquear la partida. */
  private async autoStart() {
    if (!this.room.ranked) return;
    const here = this.slots.filter((s) => !s.gone && s.connected).length;
    if (this.room.phase === "lobby" && here < 2) return this.closeRoom("No llegaron rivales suficientes.");
    await this.startNextRound();
  }

  private async closeIfIdle() {
    const idleAt = this.room.lastActivity + IDLE_CLOSE_MS;
    if (Date.now() < idleAt) return this.timers.set("idle", idleAt);
    // Los resultados pendientes de escribir van antes que la limpieza.
    if (this.persistence.pending) return this.timers.set("idle", Date.now() + IDLE_CLOSE_MS);
    await this.closeRoom("Sala cerrada por inactividad.");
  }

  private async closeRoom(reason: string) {
    this.releaseRanked();
    this.sockets.broadcast({ t: "roomClosed", reason });
    this.room = emptyRoom(Date.now());
    this.slots = []; // sin slots, los cierres que lleguen después no encuentran dueño
    this.timers.reset();
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.sockets.closeAll(1000, "cerrada");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  // ------------------------------------------------------------- estado

  private async save() {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.room.lastActivity = Date.now();
    await this.ctx.storage.put("state", { room: this.room, slots: this.slots });
  }

  /**
   * Guardado diferido del tecleo. El temporizador pendiente mantiene despierto
   * al objeto, así que la sala no puede hibernar con avance sin guardar.
   */
  private scheduleSave() {
    this.saveTimer ??= setTimeout(() => {
      this.saveTimer = null;
      this.ctx.waitUntil(this.save());
    }, SAVE_INTERVAL_MS);
  }

  private broadcastPlayers() {
    this.sockets.broadcast({ t: "players", players: playerViews(this.room, this.slots) });
  }
}
