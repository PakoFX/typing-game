import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { History } from "../../src/client/screens/Profile";

const games = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: String(i), mode: "casual", started_at: 0, final_rank: 1, total_points: 25, avg_wpm: 40, elo_delta: null, player_count: 3,
}));
const rows = (html: string) => html.split('data-label="Fecha"').length - 1;

test("el historial empieza con cinco y ofrece ver más solo si hay", () => {
  const long = renderToStaticMarkup(<History history={games(12)} />);
  expect(rows(long)).toBe(5);
  expect(long).toContain("Ver más");
  const short = renderToStaticMarkup(<History history={games(5)} />);
  expect(rows(short)).toBe(5);
  expect(short).not.toContain("Ver más");
});
