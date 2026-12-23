import { expect, test } from "bun:test";
import { resultRows } from "../../src/client/lib/resultRows";
import type { RoundEndView } from "../../src/shared/protocol";

test("la ganadora total conserva las estadísticas de su segundo puesto en la última ronda", () => {
  const end: RoundEndView = {
    round: 3, totalRounds: 3, hasNextRound: false,
    standings: [
      { slot: 0, nickname: "Luz", rank: 2, totalPoints: 43, rankDelta: 0 },
      { slot: 1, nickname: "Sol", rank: 1, totalPoints: 68, rankDelta: 0 },
    ],
    results: ["Luz", "Sol"].map((nickname, slot) => ({
      slot, nickname, rank: slot + 1, wpm: 100 - slot, points: slot ? 18 : 25,
      status: "finished", finishMs: 1000 + slot, accuracy: 1, errors: 0, charsTyped: 10,
    })),
  };
  expect(resultRows(end)[0]).toMatchObject({
    rank: 1, nickname: "Sol", result: { rank: 2, wpm: 99 }, standing: { totalPoints: 68 },
  });
  expect(resultRows({ ...end, hasNextRound: true })[0]?.nickname).toBe("Luz");
});
