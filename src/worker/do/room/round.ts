import type { RoundEndView, RoundResultView, StandingView } from "../../../shared/protocol";
import { F1_POINTS } from "../../../shared/constants";
import { rankRound, standings, type RoundEntry } from "../../../shared/scoring";
import { charsOf } from "../../../shared/typing-rules";
import { computeAccuracy, computeWpm } from "../../../shared/wpm";
import type { RoomState, Slot } from "./types";

/**
 * ¿Ya no hay a quién esperar? A un ausente no se le espera, aunque puede volver
 * mientras los demás sigan corriendo. Solo si no queda nadie conectado se le da
 * su margen: una conexión que parpadea no debe acabar una carrera a solas.
 */
export function isRoundOver(slots: readonly Slot[]): boolean {
  // A los bots no se les espera: su llegada ya se conoce.
  const racers = slots.filter((s) => s.run !== null && s.bot === null);
  if (racers.length === 0) return false;
  const pending = racers.filter((s) => s.run!.status === null);
  if (pending.some((s) => s.connected)) return false;
  return racers.some((s) => s.connected) || pending.every((s) => s.left);
}

/** Quien queda cuando todos sus rivales se fueron: gana la partida. */
export function soleSurvivor(room: RoomState, slots: readonly Slot[]): Slot | null {
  if (room.daily !== null) return null;
  const rivals = slots.filter((s) => !s.gone && s.run !== null);
  if (rivals.length < 2 || rivals.some((s) => s.bot !== null)) return null;
  const present = rivals.filter((s) => !s.left);
  return present.length === 1 ? present[0]! : null;
}

/** Da la partida por ganada: el que se quedó va primero, tenga los puntos que tenga. */
export function awardWalkover(end: RoundEndView, winner: Slot): RoundEndView {
  const rows = [...end.standings].sort((a, b) =>
    Number(b.slot === winner.slot) - Number(a.slot === winner.slot) || a.rank - b.rank);
  return {
    ...end,
    standings: rows.map((row, i) => ({ ...row, rank: i + 1, rankDelta: row.rankDelta + row.rank - (i + 1) })),
    hasNextRound: false,
    walkover: winner.slot,
  };
}

/**
 * Puntúa la ronda en curso y actualiza historial, clasificación y medias.
 * Todos reciben un estado final antes de ordenar: así ningún `undefined`
 * llega al comparador.
 */
export function scoreRound(room: RoomState, slots: readonly Slot[]): RoundEndView {
  const racers = slots.filter((s) => s.run !== null);
  const survivor = soleSurvivor(room, slots);
  // Se le cortó la carrera por quedarse sin rivales: cobra como el siguiente en llegar.
  const cut = survivor?.run?.status === null ? survivor.slot : null;

  const entries: RoundEntry[] = racers.map((s) => {
    const run = s.run!;
    // Salir a propósito borra la hora de desconexión; perder la conexión no.
    run.status ??= s.connected ? "timeout" : s.left && s.disconnectedAt === null ? "dnf" : "disconnected";
    return {
      slot: s.slot,
      status: run.status,
      finishMs: run.status === "finished" ? run.finishMs : null,
      finishSeq: run.finishSeq,
      charsTyped: Math.floor(run.typing.index), // un bot puede ir a media letra
      exitSeq: run.exitSeq,
    };
  });

  const arrived = entries.filter((e) => e.status === "finished").length;
  const ranked = rankRound(entries).map((r) => r.slot === cut ? { ...r, points: F1_POINTS[arrived] ?? 0 } : r);
  room.history.push(ranked);

  const bySlot = new Map(racers.map((s) => [s.slot, s]));
  const total = charsOf(room.text ?? "").length;

  const results: RoundResultView[] = ranked.map((r) => {
    const s = bySlot.get(r.slot)!;
    const { errors } = s.run!.typing;
    const index = Math.floor(s.run!.typing.index);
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

  const end: RoundEndView = {
    round: room.round,
    results,
    standings: table,
    hasNextRound: room.round < room.settings.totalRounds,
    totalRounds: room.settings.totalRounds,
  };
  if (!survivor) return end;
  const won = awardWalkover(end, survivor);
  room.standings = won.standings;
  return won;
}

/** Media de las rondas que terminó. Quien no terminó ninguna queda en 0. */
export function averageWpm(slot: Slot): number {
  if (slot.wpms.length === 0) return 0;
  return Math.round(slot.wpms.reduce((a, b) => a + b, 0) / slot.wpms.length);
}
