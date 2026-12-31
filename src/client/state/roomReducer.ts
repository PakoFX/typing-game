import { CROWD } from "../../shared/constants";
import {
  DEFAULT_SETTINGS, type OfficialTyping, type PlayerView, type RoomPhase, type RoomSettings,
  type RoomAccess, type RoundEndView, type RoundView, type ServerMessage, type TickPlayer,
} from "../../shared/protocol";
import { charsOf, initialState } from "../../shared/typing-rules";
import type { SocketStatus } from "../engine/RaceSocket";

export type ChatLine = Extract<ServerMessage, { t: "chat" }> & { id: number };

export interface RoomState {
  roomCode: string;
  status: SocketStatus;
  error: string | null;
  mySlot: number;
  phase: RoomPhase;
  settings: RoomSettings;
  access: RoomAccess;
  ranked: boolean;
  daily: boolean;
  watching: boolean;
  players: PlayerView[];
  tick: Map<number, TickPlayer>;
  round: RoundView | null;
  official: OfficialTyping | null;
  /** Hora del servidor en que se cierra la ronda; null mientras no llegue nadie. */
  closesAt: number | null;
  lastRound: RoundEndView | null;
  chat: ChatLine[];
  /** El último poder usado en la ronda. */
  power: Extract<ServerMessage, { t: "power" }> | null;
}

export function initialRoom(roomCode: string): RoomState {
  return {
    roomCode, status: "connecting", error: null, mySlot: -1, phase: "lobby",
    settings: DEFAULT_SETTINGS, access: "code", ranked: false, daily: false, watching: false, players: [], tick: new Map(),
    round: null, official: null, closesAt: null, lastRound: null, chat: [], power: null,
  };
}

type Action = ServerMessage | { t: "status"; status: SocketStatus; detail?: string };

function roundView({ startAt, text, phraseId, round, totalRounds, lives }: RoundView): RoundView {
  return { startAt, text, phraseId, round, totalRounds, lives };
}

function adopt(state: RoomState, { epoch, typing }: OfficialTyping): RoomState {
  if (state.watching) return { ...state, official: { epoch, typing } };
  const { index, state: run, lives, streak, done } = typing;
  const tick = new Map(state.tick);
  const { charge = false, points = 0, shield = false } = tick.get(state.mySlot) ?? {};
  tick.set(state.mySlot, { charge, points, shield, slot: state.mySlot, index, state: run, lives, streak, done });
  return { ...state, tick, official: { epoch, typing } };
}

export function roomReducer(s: RoomState, msg: Action): RoomState {
  switch (msg.t) {
    case "status":
      return { ...s, status: msg.status, error: msg.detail ?? null };
    case "welcome": {
      const room: RoomState = {
        ...initialRoom(msg.roomCode), status: "open", phase: msg.phase,
        ranked: msg.ranked, daily: msg.daily, watching: msg.watching, mySlot: msg.you.slot, players: msg.players, settings: msg.settings,
        access: msg.access ?? "code",
        round: msg.race && roundView(msg.race), closesAt: msg.closesAt ?? null, lastRound: msg.lastRound,
        chat: msg.roomCode === s.roomCode ? s.chat : [],
      };
      return msg.race ? adopt(room, msg.race) : room;
    }
    case "players":
      return { ...s, players: msg.players };
    case "settings":
      return { ...s, settings: msg.settings, access: msg.access ?? s.access };
    case "countdown":
      return adopt({
        ...s, phase: "countdown", settings: msg.settings, round: roundView(msg),
        tick: new Map(), closesAt: null, lastRound: null, error: null, power: null,
      }, {
        epoch: msg.epoch,
        typing: initialState({ text: msg.text, mode: msg.settings.mode, lives: msg.lives }),
      });
    case "correction":
      return s.round ? adopt(s, msg) : s;
    case "tick":
      if (!s.round) return s;
      {
        const tick = new Map(msg.moved ? s.tick : []);
        for (const p of msg.players) tick.set(p.slot, p);
        for (let i = 0; i + 1 < (msg.moved?.length ?? 0); i += 2) {
          const p = tick.get(msg.moved![i]!);
          if (p) tick.set(p.slot, { ...p, index: msg.moved![i + 1]! });
        }
        return { ...s, phase: "running", tick };
      }
    case "finished": {
      if (!s.round) return s;
      const tick = new Map(s.tick);
      tick.set(msg.slot, {
        lives: s.round.lives, streak: 0, state: "normal", charge: false, shield: false, ...tick.get(msg.slot),
        slot: msg.slot, index: charsOf(s.round.text).length, done: true,
      });
      return { ...s, tick, closesAt: msg.closesAt ?? s.closesAt };
    }
    case "roundEnd":
      return { ...s, phase: msg.hasNextRound ? "intermission" : "ended",
        round: null, official: null, closesAt: null, lastRound: msg };
    case "power":
      // Con mucha gente solo importan los que te tocan: si no, el aviso de otros taparía el tuyo.
      if (s.players.length > CROWD && !s.watching && msg.from !== s.mySlot && msg.to !== s.mySlot
        && !msg.hits?.some((h) => h.slot === s.mySlot)) return s;
      return { ...s, power: msg };
    case "chat":
      return { ...s, chat: [...s.chat.slice(-99), { ...msg, id: (s.chat.at(-1)?.id ?? 0) + 1 }] };
    case "error":
      return { ...s, error: msg.message };
    case "roomClosed":
      return { ...s, status: "closed", error: `Sala cerrada: ${msg.reason}` };
    default:
      return s; // `pong`, o algo de un servidor más nuevo que esta página
  }
}
