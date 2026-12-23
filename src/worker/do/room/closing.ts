import { runFromKeystrokes } from "../../../shared/ghost";
import { ulid } from "../../../shared/ids";
import type { RoundEndView } from "../../../shared/protocol";
import { charsOf } from "../../../shared/typing-rules";
import type { PersistJob } from "./RoomPersistence";
import { averageWpm } from "./round";
import type { RoomState, Slot } from "./types";

/** Copia de todo lo que D1 necesita, antes de que otra ronda lo pise. */
export function closingJobs(
  room: RoomState, slots: readonly Slot[], end: RoundEndView,
): PersistJob[] {
  const now = Date.now();
  const racers = slots.filter((s) => s.run !== null);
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
      results: end.results, players, daily: room.daily,
    },
  }];
  if (!end.hasNextRound) {
    jobs.push({
      kind: "matchEnd",
      match: {
        matchId: room.matchId!,
        seasonId: room.ranked?.seasonId ?? null,
        standings: end.standings,
        uncontested: racers.filter((s) => s.bot === null).length < 2,
        players: racers.map((s, i) => ({ ...players[i]!, avgWpm: averageWpm(s) })),
        now,
      },
    });
  }
  return jobs;
}
