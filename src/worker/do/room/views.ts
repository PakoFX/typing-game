import {
  POWER_COST,
  PROTOCOL_VERSION,
  type PlayerView,
  type RoundView,
  type ServerMessage,
} from "../../../shared/protocol";
import { initialState } from "../../../shared/typing-rules";
import type { RoomState, Slot } from "./types";

/** Traducción del estado interno a lo que ve el cliente. */

export function playerViews(room: RoomState, slots: readonly Slot[]): PlayerView[] {
  const totals = new Map(room.standings.map((s) => [s.slot, s.totalPoints]));
  return slots
    .filter((s) => !s.gone)
    .map((s) => ({
      slot: s.slot,
      nickname: s.nickname,
      color: s.color,
      isOwner: s.isOwner,
      isGuest: s.userId === null,
      isReady: s.isReady,
      connected: s.connected,
      totalPoints: totals.get(s.slot) ?? 0,
      isBot: s.bot !== null,
      device: s.device,
      mount: s.mount,
      tint: s.tint,
      hat: s.hat,
    }));
}

function roundView(room: RoomState): RoundView {
  return {
    startAt: room.roundStartAt!,
    text: room.text!,
    phraseId: room.phraseId!,
    round: room.round,
    totalRounds: room.settings.totalRounds,
    lives: room.lives,
  };
}

/** `me` es null para quien solo mira. */
export function welcomeView(room: RoomState, slots: readonly Slot[], me: Slot | null): ServerMessage {
  const racing = room.phase === "countdown" || room.phase === "running";
  // Quien volvió tarde ya está fuera de la ronda: que no le parezca que sigue.
  const typing = !me ? idleTyping(room) : me.run && { ...me.run.typing, done: me.run.typing.done || me.run.status !== null };
  return {
    t: "welcome",
    version: PROTOCOL_VERSION,
    you: { slot: me?.slot ?? -1, userId: me?.userId ?? null },
    roomCode: room.roomCode,
    phase: room.phase,
    settings: room.settings,
    access: room.access,
    players: playerViews(room, slots),
    round: room.round,
    serverTime: Date.now(),
    ranked: room.ranked !== null,
    daily: room.daily !== null,
    watching: me === null,
    closesAt: racing ? room.closesAt ?? null : null,
    race: racing && typing ? { ...roundView(room), epoch: me?.epoch ?? 0, typing } : null,
    lastRound: room.phase === "intermission" || room.phase === "ended" ? room.lastRound : null,
  };
}

const idleTyping = (room: RoomState) =>
  initialState({ text: room.text ?? "", mode: room.settings.mode, lives: room.lives });

export function countdownView(room: RoomState, me: Slot | null): ServerMessage {
  return {
    t: "countdown",
    ...roundView(room),
    epoch: me?.epoch ?? 0,
    serverTime: Date.now(),
    settings: room.settings,
  };
}

export function tickView(slots: readonly Slot[]): ServerMessage {
  return {
    t: "tick",
    ts: Date.now(),
    players: slots
      .filter((s) => s.run !== null)
      .map((s) => {
        const { index, state, lives, streak } = s.run!.typing;
        const { status, points = 0, shield } = s.run!;
        return { slot: s.slot, index, state, lives, streak, done: status !== null, charge: points >= POWER_COST.mud, points, shield };
      }),
  };
}
