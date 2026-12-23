import type { RoundEndView, RoundResultView, StandingView } from "../../../shared/protocol";
import { rankRound, standings, type RoundEntry } from "../../../shared/scoring";
import { charsOf } from "../../../shared/typing-rules";
import { computeAccuracy, computeWpm } from "../../../shared/wpm";
import type { RoomState, Slot } from "./types";

/** ¿Queda alguien corriendo? Sin corredores no hay ronda que cerrar. */
export function isRoundOver(slots: readonly Slot[]): boolean {
  // A los bots no se les espera: su llegada ya se conoce.
  const racers = slots.filter((s) => s.run !== null && s.bot === null);
  return racers.length > 0 && racers.every((s) => s.run!.status !== null);
}

/**
 * Puntúa la ronda en curso y actualiza historial, clasificación y medias.
 * Todos reciben un estado final antes de ordenar: así ningún `undefined`
 * llega al comparador.
 */
export function scoreRound(room: RoomState, slots: readonly Slot[]): RoundEndView {
  const racers = slots.filter((s) => s.run !== null);

  const entries: RoundEntry[] = racers.map((s) => {
    const run = s.run!;
    run.status ??= s.connected ? "timeout" : "disconnected";
    return {
      slot: s.slot,
      status: run.status,
      finishMs: run.status === "finished" ? run.finishMs : null,
      finishSeq: run.finishSeq,
      charsTyped: run.typing.index,
      exitSeq: run.exitSeq,
    };
  });

  const ranked = rankRound(entries);
  room.history.push(ranked);

  const bySlot = new Map(racers.map((s) => [s.slot, s]));
  const total = charsOf(room.text ?? "").length;

  const results: RoundResultView[] = ranked.map((r) => {
    const s = bySlot.get(r.slot)!;
    const { index, errors } = s.run!.typing;
    const finished = r.status === "finished";
    // El WPM sale del recuento del servidor. El del cliente no se guarda jamás.
    const wpm = finished ? computeWpm(total, r.finishMs ?? 0) : 0;
    if (finished) s.wpms.push(wpm);
    return {
      slot: r.slot,
      nickname: s.nickname,
      status: r.status,
      rank: r.rank,
      points: r.points,
      finishMs: finished ? r.finishMs : null,
      wpm,
      accuracy: computeAccuracy(index, errors),
      errors,
      charsTyped: index,
    };
  });

  const table: StandingView[] = standings(room.history, room.standings).map((row) => ({
    slot: row.slot,
    nickname: bySlot.get(row.slot)?.nickname ?? "",
    rank: row.rank,
    totalPoints: row.totalPoints,
    rankDelta: row.rankDelta,
  }));
  room.standings = table;

  return {
    round: room.round,
    results,
    standings: table,
    hasNextRound: room.round < room.settings.totalRounds,
    totalRounds: room.settings.totalRounds,
  };
}

/** Media de las rondas que terminó. Quien no terminó ninguna queda en 0. */
export function averageWpm(slot: Slot): number {
  if (slot.wpms.length === 0) return 0;
  return Math.round(slot.wpms.reduce((a, b) => a + b, 0) / slot.wpms.length);
}
