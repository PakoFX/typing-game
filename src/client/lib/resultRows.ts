import type { RoundEndView } from "../../shared/protocol";

export function resultRows({ results, standings, hasNextRound }: RoundEndView) {
  const order = hasNextRound ? results : standings;
  return [...order].sort((a, b) => a.rank - b.rank).map(({ slot, rank, nickname }) => ({
    slot, rank, nickname,
    standing: standings.find(s => s.slot === slot),
    result: results.find(r => r.slot === slot),
  }));
}
