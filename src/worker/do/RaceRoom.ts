import { DurableObject } from "cloudflare:workers";
import { CROWD, LIVES_BY_DIFFICULTY, MAX_PLAYERS } from "../../shared/constants";
import { ulid } from "../../shared/ids";
import { findItem, DEFAULT_MOUNT, NO_HAT } from "../../shared/stable";
import {
  CLOSE_KICKED, parseClientMessage, parseDevice, type ClientMessage, type EnterRefusal, type PowerKind, type RoomAccess, type RoundEndView,
} from "../../shared/protocol";
import type { FinishStatus } from "../../shared/scoring";
import { sanitizeChat, sanitizeNickname } from "../../shared/text-normalize";
import { charsOf, type TypingConfig } from "../../shared/typing-rules";
import { computeWpm } from "../../shared/wpm";
import type { Env } from "../index";
import {
  createSlot, type Identity, keyOf, resetForRematch, emptyRoom, SLOT_DEFAULTS, ensureOwner, findSlot, isColorFree, ROUND_HARD_CAP_MS,
  sanitizeSettings, uniqueNickname,
} from "./room/lobby";
import { areFriends } from "../lib/friends";
import { hashPassword, verifyPassword } from "../lib/password";
import { dailyPhrase } from "../lib/daily";
import { advanceBots, createBot, isRacingBot, planEnd, planMistakes, planRun } from "./room/bots";
import { usePower } from "./room/powers";
import { countPhraseUse, phrasesSeenBy, pickPhrase, RECENT_PHRASES } from "./room/phrases";
import { closingJobs, matchEndJob } from "./room/closing";
import { RoomDirectory } from "./room/RoomDirectory";
import { RoomPersistence } from "./room/RoomPersistence";
import { RoomSockets } from "./room/RoomSockets";
import { RoomTimers, type TimerKind } from "./room/RoomTimers";
import { awardWalkover, isRoundOver, scoreRound, soleSurvivor } from "./room/round";
import type { RoomState, Slot } from "./room/types";
import { applyFrame, newRun, resetEpoch } from "./room/typing";
import { countdownView, playerViews, TickDiff, tickView, welcomeView } from "./room/views";

const COUNTDOWN_MS = 3500;
/** La primera salida con poderes da tiempo de leer qué hace cada uno. */
const GUIDE_COUNTDOWN_MS = 9000;
/** Cuánto se espera a un desconectado antes de darlo por perdido. */
const LOBBY_GRACE_MS = 45_000;
const RACE_GRACE_MS = 15_000; // en carrera no se le espera, pero su rival aún no gana
/** Margen tras el PRIMERO en llegar: uno parado no puede retener a los demás. */
const FINISH_GRACE_MS = 30_000;
const IDLE_CLOSE_MS = 30 * 60 * 1000;
/** El tecleo se guarda como mucho una vez por segundo: cada escritura se factura. */
const SAVE_INTERVAL_MS = 1000;
/** Con mucha gente cada guardado copia mucho más. */
const CROWD_SAVE_INTERVAL_MS = 3000;
/** Ranked: espera a que lleguen todos, pausa al estar completos y descanso entre rondas. */
const RANKED_ARRIVAL_MS = 30_000;
const RANKED_READY_MS = 4_000;
const RANKED_BREAK_MS = 10_000;

/** Cada cuánto avanzan los bots. */
const BOT_STEP_MS = 100;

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
  private directory: RoomDirectory;

  /** Hay una ronda eligiendo frase: un segundo «iniciar» no debe crear otra. */
  private starting = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private ticks = new TickDiff();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.timers = new RoomTimers(ctx.storage);
    this.sockets = new RoomSockets(ctx);
    this.persistence = new RoomPersistence(ctx.storage, env.DB, this.timers);
    this.directory = new RoomDirectory(env.DB);

    // Nada atiende peticiones hasta que el estado está cargado.
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<{ room: RoomState; slots: Slot[] }>("state");
      // Sobre los valores por defecto: una sala abierta con la versión anterior
      // no trae los campos nuevos.
      const blank = emptyRoom(Date.now());
      this.room = { ...blank, ...saved?.room, settings: { ...blank.settings, ...saved?.room.settings } };
      this.slots = (saved?.slots ?? []).map((s) => ({ ...SLOT_DEFAULTS, ...s }));
      await this.timers.load();
      await this.persistence.load();
      if (this.room.phase === "running") this.paceBots();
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

    const watch = request.headers.get("x-watch") === "1";
    if (watch && !this.room.roomCode) return Response.json({ error: "room_not_found" }, { status: 404 });

    if (!this.room.roomCode) {
      if (!ranked && url.searchParams.get("create") !== "1") {
        return Response.json({ error: "room_not_found" }, { status: 404 });
      }
      this.room.roomCode = url.searchParams.get("room") ?? "";
      this.room.ranked = ranked;
      if (request.headers.get("x-daily") === "1") {
        this.room.daily = "";
        this.room.settings.totalRounds = 1;
      }
      await this.timers.set("idle", Date.now() + IDLE_CLOSE_MS);
      if (ranked) await this.timers.set("autoStart", Date.now() + RANKED_ARRIVAL_MS);
    } else if (!this.room.ranked) {
      const refusal = await this.refusalFor(who);
      if (refusal) return Response.json({ error: refusal }, { status: 403 });
    }
    if (watch) return this.admitWatcher();
    if (this.room.ranked && !(who.userId && this.room.ranked.roster.includes(who.userId))) {
      return Response.json({ error: "ranked_no_asignado" }, { status: 403 });
    }

    const slot = this.claimSlot(who, sanitizeNickname(request.headers.get("x-auth-name") ?? ""));
    if (!slot) return Response.json({ error: "room_full" }, { status: 409 });
    slot.mount = findItem("mount", request.headers.get("x-mount"))?.id ?? DEFAULT_MOUNT;
    slot.hat = findItem("hat", request.headers.get("x-hat"))?.id ?? NO_HAT;
    slot.device = parseDevice(url.searchParams.get("device"));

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
    // Con los poderes que ya tenía y dónde va cada quien.
    if (this.room.phase === "running") this.sockets.send(server, tickView(this.slots));
    // El reto del día no tiene a quién esperar.
    if (this.room.daily !== null) this.ctx.waitUntil(this.startNextRound());
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Null si puede pasar. Quien ya tiene su lugar siempre puede volver a él. */
  private async refusalFor(who: Identity): Promise<EnterRefusal | null> {
    if (findSlot(this.slots, who)) return null;
    if (this.room.kicked.includes(keyOf(who))) return "kicked";
    if (this.room.invited.includes(keyOf(who))) return null;
    if (this.room.access === "password") {
      return this.room.unlocked.includes(keyOf(who)) ? null : "password_required";
    }
    if (this.room.access === "friends") {
      const host = this.slots.find((s) => s.isOwner)?.userId;
      return host && who.userId && await areFriends(this.env.DB, host, who.userId) ? null : "friends_only";
    }
    return null;
  }

  /** Se llama antes de abrir el socket: da la contraseña y dice por qué no se puede entrar. */
  async enter(who: Identity, password: string | null, watch: boolean): Promise<EnterRefusal | null> {
    if (!this.room.roomCode) return "not_found";
    let refusal = await this.refusalFor(who);
    if (refusal === "password_required" && password !== null) {
      const stored = this.room.password;
      if (!stored || !(await verifyPassword(password, stored))) return "wrong_password";
      // La cambiaron mientras se comprobaba.
      if (this.room.password !== stored) return "password_required";
      this.room.unlocked = [...this.room.unlocked.slice(-199), keyOf(who)];
      await this.save();
      refusal = null;
    }
    if (refusal || watch || findSlot(this.slots, who)) return refusal;
    const inLobby = this.room.phase === "lobby";
    if ((this.room.ranked && !inLobby) || this.room.daily !== null) return "racing";
    // En la sala se quita un bot para hacer lugar; en carrera ya no.
    return this.slots.filter((s) => !s.gone && (s.bot === null || !inLobby)).length >= MAX_PLAYERS ? "full" : null;
  }

  /**
   * Antes de avisar a un amigo. La invitación de quien manda le abre la puerta;
   * la de los demás solo avisa, y valen las reglas de la sala.
   */
  async invite(asker: string, guest: string): Promise<"not_here" | "inside" | "kicked" | "friends_only" | null> {
    const from = this.slots.find((s) => s.userId === asker && !s.gone && !s.left);
    if (!from || this.room.ranked || this.room.daily !== null) return "not_here";
    const who = { userId: guest, guestId: null };
    if (this.slots.some((s) => s.userId === guest && !s.gone && s.connected)) return "inside";
    if (!from.isOwner) {
      const refusal = await this.refusalFor(who);
      return refusal === "kicked" || refusal === "friends_only" ? refusal : null;
    }
    const key = keyOf(who);
    this.room.kicked = this.room.kicked.filter((k) => k !== key);
    this.room.invited = [...this.room.invited.filter((k) => k !== key).slice(-199), key];
    await this.save();
    return null;
  }

  /** La cuenta de quien ocupa un lugar, solo para quien también está en la sala. */
  async accountAt(asker: string, slot: number): Promise<string | null> {
    if (!this.slots.some((s) => s.userId === asker && !s.gone)) return null;
    return this.slots.find((s) => s.slot === slot && !s.gone)?.userId ?? null;
  }

  /** Las demás cuentas de la sala y su lugar, solo para quien también está en ella. */
  async accountsBeside(asker: string): Promise<{ slot: number; userId: string }[]> {
    const here = this.slots.filter((s) => !s.gone && s.userId !== null);
    if (!here.some((s) => s.userId === asker)) return [];
    return here.filter((s) => s.userId !== asker).map((s) => ({ slot: s.slot, userId: s.userId! }));
  }

  /** Quien mira recibe lo mismo que los demás, pero no ocupa lugar. */
  private admitWatcher(): Response {
    if (this.room.ranked || this.room.daily !== null) {
      return Response.json({ error: "no_se_puede_mirar" }, { status: 403 });
    }
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    if (!this.sockets.acceptWatcher(server)) {
      return Response.json({ error: "room_full" }, { status: 409 });
    }
    this.sockets.send(server, welcomeView(this.room, this.slots, null));
    if (this.room.phase === "running") this.sockets.send(server, tickView(this.slots));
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
    const present = this.slots.filter((s) => !s.gone);
    if (this.room.ranked && (this.room.phase !== "lobby" || this.starting)) return null;
    if (this.room.daily !== null && present.length > 0) return null;
    // Una persona siempre tiene preferencia sobre un bot, menos si ya está corriendo.
    if (present.length >= MAX_PLAYERS && this.room.phase === "lobby") this.removeBot(present.findLast((s) => s.bot !== null)?.slot);
    const slot = createSlot(this.slots, who, nickname);
    if (!slot) return null;
    this.slots.push(slot);
    // Con la ronda en marcha sale desde el principio y con el reloj ya corriendo: remontar es cosa suya.
    if (this.room.phase === "countdown" || this.room.phase === "running") slot.run = newRun(this.typingConfig());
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
    await this.settle();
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
      case "rematch":
        if (slot.isOwner && await this.backToLobby()) await this.startNextRound();
        return;
      case "toLobby":
        if (this.room.daily === null) await this.backToLobby();
        return;
      case "power":
        this.handlePower(slot, msg.kind);
        return;
      case "giveUp":
        await this.giveUp(slot);
        return;
      case "leave":
        await this.handleLeave(slot);
        this.sockets.close(ws, 1000, "leave");
        return;
      default:
        await this.handleLobby(slot, msg);
    }
  }

  /** Se cambió en el establo estando en la sala. El Worker ya comprobó que se lo ganó. */
  async dress(userId: string, mount: string, hat: string): Promise<void> {
    const slot = this.slots.find((s) => s.userId === userId && !s.gone);
    if (!slot) return;
    slot.mount = mount;
    slot.hat = hat;
    await this.save();
    this.broadcastPlayers();
  }

  /** Cambios que solo valen antes de empezar. */
  private async handleLobby(
    slot: Slot,
    msg: Extract<ClientMessage, { t: "setName" | "setColor" | "setTint" | "ready" | "settings" | "addBot" | "removeBot" | "access" | "kick" | "handOver" }>,
  ) {
    if (this.room.phase !== "lobby" || this.starting) return;

    if (msg.t === "settings") {
      if (!slot.isOwner || this.room.ranked || this.room.daily !== null) return;
      this.room.settings = sanitizeSettings({ ...this.room.settings, ...msg.settings });
      await this.save();
      this.broadcastSettings();
      return;
    }

    if (msg.t === "access" || msg.t === "kick" || msg.t === "handOver") {
      if (!slot.isOwner || this.room.ranked || this.room.daily !== null) return;
      if (msg.t === "handOver") return this.handOver(slot, msg.slot);
      return msg.t === "access" ? this.setAccess(slot, msg.access, msg.password) : this.kick(slot, msg.slot);
    }

    if (msg.t === "addBot" || msg.t === "removeBot") {
      if (!slot.isOwner || this.room.ranked || this.room.daily !== null) return;
      if (msg.t === "removeBot") this.removeBot(msg.slot);
      else {
        const bot = createBot(this.slots, msg.level);
        if (bot) this.slots.push(bot);
      }
    } else if (msg.t === "setName") {
      slot.nickname = uniqueNickname(this.slots, sanitizeNickname(msg.name, slot.nickname), slot);
    } else if (msg.t === "setColor") {
      if (!isColorFree(this.slots, msg.color, slot)) return;
      slot.color = msg.color;
    } else if (msg.t === "setTint") {
      slot.tint = msg.on;
    } else {
      slot.isReady = msg.ready;
    }
    await this.save();
    this.broadcastPlayers();
  }

  private async setAccess(owner: Slot, access: RoomAccess, password?: string) {
    // Sin cuenta no hay amigos, y sin contraseña no hay nada que pedir.
    if (access === "friends" && !owner.userId) return;
    if (access === "password") {
      if (password) {
        const stored = await hashPassword(password);
        if (!owner.isOwner || this.room.phase !== "lobby") return; // cambió mientras se cifraba
        this.room.password = stored;
        this.room.unlocked = [];
      }
      if (!this.room.password) return;
    }
    this.room.access = access;
    this.room.invited = [];
    await this.save();
    this.broadcastSettings();
  }

  private broadcastSettings() {
    this.sockets.broadcast({ t: "settings", settings: this.room.settings, access: this.room.access });
  }

  private async kick(owner: Slot, target: number) {
    const slot = this.slots.find((s) => s.slot === target && !s.gone);
    if (!slot || slot === owner || slot.bot !== null) return;
    this.room.kicked.push(keyOf(slot));
    slot.connected = false;
    slot.disconnectedAt = null;
    slot.gone = true;
    this.sockets.closeSlot(slot, CLOSE_KICKED, "El anfitrión te sacó de la sala.");
    await this.save();
    this.broadcastPlayers();
  }

  /** Solo a alguien presente: si se le diera a quien se fue, la sala quedaría sin nadie que la empiece. */
  private async handOver(owner: Slot, target: number) {
    const slot = this.slots.find((s) => s.slot === target && !s.gone);
    if (!slot || slot === owner || slot.bot !== null || !slot.connected || slot.left) return;
    owner.isOwner = false;
    slot.isOwner = true;
    await this.save(); // y si la sala era «solo amigos» y la hereda un invitado, queda con código
    this.broadcastPlayers();
  }

  private removeBot(slot: number | undefined) {
    this.slots = this.slots.filter((s) => s.slot !== slot || s.bot === null);
  }

  /** Terminada la partida, regresa a todos a la sala con las mismas reglas. */
  private async backToLobby(): Promise<boolean> {
    if (this.room.phase !== "ended" || this.room.ranked) return false;
    this.slots = resetForRematch(this.room, this.slots);
    await this.save();
    for (const s of this.slots) this.sockets.sendTo(s, welcomeView(this.room, this.slots, s));
    this.sockets.sendToWatchers(welcomeView(this.room, this.slots, null));
    return true;
  }

  private handlePower(slot: Slot, kind: PowerKind) {
    if (this.room.phase !== "running" || !this.room.settings.powers) return;
    const elapsed = this.elapsed();
    this.moveBots(elapsed); // para no gastarlo en un bot que ya llegó
    const hits = usePower(this.slots, slot, kind, elapsed);
    if (!hits) return;
    // El tropiezo cambió su estado oficial: tiene que enterarse ya.
    for (const { target, blocked } of hits) {
      if (kind !== "shield" && !blocked && target.bot === null) this.correct(target);
    }
    const views = hits.map(({ target, blocked }) => ({ slot: target.slot, blocked }));
    this.sockets.broadcast(kind === "storm"
      ? { t: "power", kind, from: slot.slot, to: -1, blocked: false, hits: views }
      : { t: "power", kind, from: slot.slot, to: views[0]!.slot, blocked: views[0]!.blocked });
    this.scheduleTick();
    this.scheduleSave();
  }

  private elapsed(): number {
    return Date.now() - (this.room.roundStartAt ?? Infinity);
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
    if (this.room.phase === "lobby") slot.gone = true;
    else slot.left = true;
    ensureOwner(this.slots);
    await this.save();
    this.broadcastPlayers();
    await this.settle();
  }

  private async giveUp(slot: Slot) {
    if (!slot.run || slot.run.status !== null) return;
    this.exitRace(slot, "dnf");
    if (slot.run.status === null) return; // la ronda no está en marcha
    this.correct(slot);
    this.scheduleTick();
    await this.save();
    await this.settle();
  }

  private async handleKeys(slot: Slot, msg: Extract<ClientMessage, { t: "keys" }>) {
    const { run } = slot;
    if (!run || run.status !== null) return;
    if (msg.epoch !== slot.epoch) return; // iba en vuelo cuando se le corrigió

    const elapsed = this.elapsed();
    // La alarma de salida puede retrasarse; quien ya puede teclear no debe pagarlo.
    if (this.room.phase === "countdown" && elapsed >= 0) this.openGate();
    if (this.room.phase === "countdown") return this.correct(slot);
    if (this.room.phase !== "running") return;
    if (elapsed > this.roundLimit()) return this.closeRound(); // la alarma viene retrasada

    const applied = applyFrame(run, this.typingConfig(), msg, elapsed);
    if (run.typing.done) {
      if (run.typing.outcome === "finished") await this.finish(slot, elapsed);
      else this.exitRace(slot, "eliminated");
      // Cien llegadas casi juntas serían cien copias de la sala; el cierre de la ronda sí se confirma.
      if (this.slots.length > CROWD) this.scheduleSave();
      else await this.save();
    } else {
      if (!applied) this.correct(slot);
      this.scheduleSave();
    }
    this.scheduleTick();
    await this.settle();
  }

  /** Impone el estado oficial al cliente y descarta lo que tuviera en vuelo. */
  private correct(slot: Slot) {
    this.bumpEpoch(slot);
    const { typing, status } = slot.run!;
    this.sockets.sendTo(slot, {
      t: "correction", epoch: slot.epoch, typing: { ...typing, done: typing.done || status !== null },
    });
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
      const phrase = await this.nextPhrase();
      // Mientras se buscaba la frase pudo irse el rival: no se corre a solas por puntos.
      const alone = phase === "lobby"
        ? this.room.ranked !== null && this.slots.filter((s) => !s.gone).length < 2
        : soleSurvivor(this.room, this.slots) !== null;
      if (alone && phase === "lobby") return await this.closeRoom("No llegaron rivales suficientes.");
      if (alone) return; // la partida se cierra abajo
      if (phrase) await this.startRound(phrase);
      else this.sockets.broadcast({ t: "error", code: "no_phrases", message: "No hay frases disponibles." });
    } catch (err) {
      console.error("no se pudo iniciar la ronda", err);
      this.sockets.broadcast({
        t: "error", code: "start_failed", message: "No se pudo iniciar la ronda. Inténtalo otra vez.",
      });
      if (this.room.ranked) await this.timers.set("autoStart", Date.now() + RANKED_BREAK_MS);
    } finally {
      this.starting = false;
      await this.settle(); // lo que haya cambiado mientras arrancaba
    }
  }

  private async nextPhrase(): Promise<{ id: string; text: string } | null> {
    if (this.room.daily === null) {
      const accounts = this.slots.flatMap((s) => (!s.gone && s.userId ? [s.userId] : []));
      // Si el historial no se puede leer, se corre igual con lo que recuerda la sala.
      const seen = await phrasesSeenBy(this.env.DB, accounts).catch((err) => {
        console.error("no se pudo leer el historial de frases", err);
        return [];
      });
      return pickPhrase(this.env.DB, this.room.settings, [...seen, ...(this.room.recentPhrases ?? [])]);
    }
    // Se vuelve a preguntar en cada intento: la sala pudo cruzar la medianoche.
    const phrase = await dailyPhrase(this.env.DB);
    if (!phrase) return null;
    this.room.daily = phrase.day;
    this.room.settings = { ...this.room.settings, category: phrase.category, difficulty: phrase.difficulty };
    return phrase;
  }

  private async startRound(phrase: { id: string; text: string }) {
    this.slots = this.slots.filter((s) => !s.gone);
    if (this.slots.length === 0) return;

    const { room } = this;
    const now = Date.now();
    const isFirst = room.phase === "lobby";
    const startAt = now + (isFirst && room.settings.powers ? GUIDE_COUNTDOWN_MS : COUNTDOWN_MS);

    this.ticks.reset();
    room.round += 1;
    room.seq = 0;
    room.phase = "countdown";
    room.roundStartAt = startAt;
    room.phraseId = phrase.id;
    room.recentPhrases = [...(room.recentPhrases ?? []), phrase.id].slice(-RECENT_PHRASES);
    room.text = phrase.text;
    room.lives = room.settings.lives || (LIVES_BY_DIFFICULTY[room.settings.difficulty] ?? 3);
    room.matchId ??= ulid(now);
    room.roundId = ulid(now);

    for (const slot of this.slots) {
      slot.run = newRun(this.typingConfig());
      slot.isReady = slot.bot !== null;
      if (slot.bot) {
        slot.mistakes = planMistakes(this.typingConfig(), slot.bot);
        slot.plan = planRun(phrase.text, slot.bot, slot.mistakes);
      }
      this.bumpEpoch(slot);
    }

    await this.persistence.enqueue({
      kind: "roundStart",
      match: isFirst
        ? {
            matchId: room.matchId, roomCode: room.roomCode, settings: room.settings,
            seasonId: room.ranked?.seasonId ?? null, playerCount: this.slots.length, startedAt: now,
            solo: room.daily !== null,
          }
        : null,
      round: {
        roundId: room.roundId, matchId: room.matchId, roundNo: room.round,
        phraseId: phrase.id, startedAt: startAt,
      },
    });
    room.closesAt = null;
    await this.timers.clear(...ROUND_TIMERS, "autoStart");
    await this.timers.set("gun", startAt);
    await this.timers.set("hardCap", startAt + ROUND_HARD_CAP_MS);
    if (room.settings.timeLimitSeconds > 0) {
      await this.timers.set("timeLimit", startAt + room.settings.timeLimitSeconds * 1000);
    }
    // En carrera el margen es más corto que en la sala: quien ya faltaba no lo estira.
    const grace = this.nextGrace();
    if (Number.isFinite(grace)) await this.timers.set("grace", Math.max(now, grace));
    await this.save();

    for (const slot of this.slots) this.sockets.sendTo(slot, countdownView(room, slot));
    this.sockets.sendToWatchers(countdownView(room, null));

    // Fuera del camino caliente: la cuenta atrás no espera a D1.
    this.ctx.waitUntil(this.flush());
    this.ctx.waitUntil(countPhraseUse(this.env.DB, phrase.id).catch(() => {}));
  }

  private openGate() {
    this.room.phase = "running";
    this.scheduleSave();
    // Sin este tick, quien no teclea nunca se entera de que la ronda empezó.
    this.scheduleTick();
    this.paceBots();
  }

  /**
   * Hace avanzar a los bots mientras dure la ronda. Sus tiempos están en su
   * plan, así que perder este temporizador retrasa la animación, no el resultado.
   */
  private paceBots() {
    if (this.botTimer !== null || !this.slots.some(isRacingBot)) return;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.room.phase !== "running") return;
      this.moveBots(this.elapsed());
      this.scheduleTick();
      this.paceBots();
    }, BOT_STEP_MS);
  }

  private roundLimit(): number {
    return this.room.settings.timeLimitSeconds * 1000 || ROUND_HARD_CAP_MS;
  }

  private moveBots(elapsed: number) {
    const arrived = advanceBots(this.slots, Math.min(elapsed, this.roundLimit()));
    for (const bot of arrived) this.stampFinish(bot, planEnd(bot));
    if (arrived.length > 0) this.scheduleSave();
  }

  /** El sello de llegada lo pone el servidor, con SU reloj, para todos por igual. */
  private async finish(slot: Slot, elapsed: number) {
    this.moveBots(elapsed); // los que ya habían llegado, antes que esta persona

    // Un bot rápido no puede dejar sin tiempo a quien va despacio.
    const isFirst = !this.slots.some((s) => s.bot === null && s.run?.status === "finished");
    const graceEnd = Date.now() + FINISH_GRACE_MS;
    if (isFirst) this.room.closesAt = Math.min(graceEnd, this.room.roundStartAt! + this.roundLimit());
    this.stampFinish(slot, Math.max(0, elapsed));
    if (isFirst) await this.timers.set("finishGrace", graceEnd);
  }

  private stampFinish(slot: Slot, finishMs: number) {
    const run = slot.run!;
    run.status = "finished";
    run.finishSeq = ++this.room.seq;
    run.finishMs = finishMs;
    this.sockets.broadcast({
      t: "finished",
      slot: slot.slot,
      rank: this.slots.filter((s) => s.run?.status === "finished").length,
      finishMs: run.finishMs,
      closesAt: this.room.closesAt ?? null,
      wpm: computeWpm(charsOf(this.room.text ?? "").length, run.finishMs),
    });
  }

  private exitRace(slot: Slot, status: FinishStatus) {
    const racing = this.room.phase === "countdown" || this.room.phase === "running";
    if (!racing || !slot.run || slot.run.status !== null) return;
    slot.run.status = status;
    slot.run.exitSeq = ++this.room.seq;
  }

  /** Cierra la ronda si no hay a quién esperar, o la partida si solo queda uno. */
  private async settle() {
    if (this.starting) return; // se revisa al terminar de arrancar
    const { phase } = this.room;
    const survivor = soleSurvivor(this.room, this.slots);
    if (phase === "countdown" || phase === "running") {
      // En ranked se gana ahí mismo; en las demás la ronda sigue, por si quien se fue vuelve.
      if ((survivor && this.room.ranked) || isRoundOver(this.slots)) await this.closeRound();
    } else if (phase === "intermission" && survivor) {
      await this.endByWalkover(survivor);
    }
  }

  /** Se fueron todos entre rondas: no hay ronda que puntuar, solo partida que cerrar. */
  private async endByWalkover(winner: Slot) {
    const { room } = this;
    const end = awardWalkover(room.lastRound!, winner);
    room.phase = "ended";
    room.lastRound = end;
    room.standings = end.standings;
    await this.persistence.enqueue(matchEndJob(room, this.slots, end));
    await this.timers.clear("autoStart");
    await this.save();
    this.sockets.broadcast({ t: "roundEnd", ...end });
    this.ctx.waitUntil(this.flush());
  }

  /**
   * Cierra y puntúa. La fase cambia ANTES de cualquier await: es lo que impide
   * que una segunda llamada puntúe la misma ronda otra vez.
   */
  private async closeRound() {
    const { room } = this;
    if (room.phase !== "running" && room.phase !== "countdown") return;
    // Con todas las personas fuera, los bots corren lo que les falta de golpe.
    // Si cerró el reloj, se quedan donde iban.
    this.moveBots(isRoundOver(this.slots) ? Infinity : Math.max(0, this.elapsed()));
    room.phase = "scoring";

    const end = scoreRound(room, this.slots);
    room.lastRound = end;
    room.phase = end.hasNextRound ? "intermission" : "ended";

    await this.persistence.enqueue(...closingJobs(room, this.slots, end));
    await this.timers.clear(...ROUND_TIMERS);
    if (room.ranked && end.hasNextRound) {
      await this.timers.set("autoStart", Date.now() + RANKED_BREAK_MS);
    }
    await this.save();

    this.sockets.broadcast({ t: "roundEnd", ...end });
    this.ctx.waitUntil(this.flush());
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
      else slot.left = true; // puede volver, pero ya no cuenta como rival
    }
    ensureOwner(this.slots);

    const next = this.nextGrace();
    if (Number.isFinite(next)) await this.timers.set("grace", next);
    await this.save();
    this.broadcastPlayers();
    await this.settle();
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
    const { roomCode } = this.room;
    this.room = emptyRoom(Date.now());
    this.slots = []; // sin slots, los cierres que lleguen después no encuentran dueño
    this.ctx.waitUntil(this.directory.publish(this.room, this.slots, roomCode));
    this.timers.reset();
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.botTimer !== null) clearTimeout(this.botTimer);
    this.botTimer = null;
    this.sockets.closeAll(1000, "cerrada");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  // ------------------------------------------------------------- estado

  /**
   * `progress`: solo avanzó el tecleo. No retiene los mensajes hasta que el disco
   * confirme (perder un momento de tecleo es aceptable y esperar frenaba a toda la
   * sala) ni toca la lista de salas, que no lo enseña.
   */
  private async save(progress = false) {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.room.lastActivity = Date.now();
    this.keepReachable();
    await this.ctx.storage.put("state", { room: this.room, slots: this.slots }, { allowUnconfirmed: progress });
    if (progress) return;
    const slots = this.slots.map((s) => (s.connected && !s.bot && !this.sockets.isOpen(s) ? { ...s, connected: false } : s));
    this.ctx.waitUntil(this.directory.publish(this.room, slots));
  }

  /** Si la sala «solo amigos» la hereda un invitado, nadie más podría entrar: queda con el código. */
  private keepReachable() {
    const owner = this.slots.find((s) => s.isOwner && !s.gone);
    if (this.room.access !== "friends" || !owner || owner.userId) return;
    this.room.access = "code";
    this.broadcastSettings();
  }

  /**
   * Guardado diferido del tecleo. El temporizador pendiente mantiene despierto
   * al objeto, así que la sala no puede hibernar con avance sin guardar.
   */
  private scheduleSave() {
    this.saveTimer ??= setTimeout(() => {
      this.saveTimer = null;
      this.ctx.waitUntil(this.save(true));
    }, this.slots.length > CROWD ? CROWD_SAVE_INTERVAL_MS : SAVE_INTERVAL_MS);
  }

  private scheduleTick() {
    this.sockets.scheduleTick(
      () => (this.slots.length > CROWD ? this.ticks.next(this.slots) : tickView(this.slots)), this.slots.length);
  }

  private broadcastPlayers() {
    this.sockets.broadcast({ t: "players", players: playerViews(this.room, this.slots) });
  }
}
