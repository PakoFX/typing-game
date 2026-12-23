import { useState } from "react";
import useSWR from "swr";
import { Retry } from "../components/Retry";
import { Credits } from "../components/Credits";
import { RankBadge } from "../components/icons";
import { fetcher } from "../lib/api";

type Kind = "wpm" | "daily" | "wins" | "ranked";

const TABS: [Kind, string][] = [
  ["wpm", "Mejor WPM"],
  ["daily", "Hoy"],
  ["wins", "Victorias"],
  ["ranked", "Ranked"],
];

interface Row {
  username: string;
  best_wpm?: number;
  races?: number;
  wins?: number;
  matches?: number;
  rating?: number;
  peak_rating?: number;
  matches_played?: number;
}

interface BoardData {
  kind: Kind;
  rows: Row[];
  day?: string;
  season?: { id: string; name: string; endsAt: number } | null;
}

async function loadBoard(url: string) {
  const board = await fetcher<BoardData>(url);
  if (!Array.isArray(board?.rows)) throw new Error("Clasificación no disponible.");
  return board;
}

export function Boards({ onBack }: { onBack: () => void }) {
  const [kind, setKind] = useState<Kind>("wpm");
  const { data, isLoading, error, mutate } = useSWR<BoardData>(`/api/leaderboard?kind=${kind}`, loadBoard);

  return (
    <div className="boards">
      <div className="card-title"><h2>Clasificaciones</h2></div>

      <div className="tabs">
        {TABS.map(([k, label]) => (
          <button key={k} className={`tab${kind === k ? " on" : ""}`} onClick={() => setKind(k)}>
            <span>{label}</span>
          </button>
        ))}
      </div>

      {kind === "ranked" && data?.season && (
        <p className="muted">
          {data.season.name} · termina el{" "}
          {new Date(data.season.endsAt).toLocaleDateString("es")}
        </p>
      )}

      {error ? <Retry error={error} retry={() => void mutate()} /> :
        <BoardTable kind={kind} data={data} isLoading={isLoading} />}

      <div className="results-actions">
        <button className="btn btn-ghost btn-lg" onClick={onBack}>Volver</button>
      </div>
      <Credits />
    </div>
  );
}

function BoardTable({ kind, data, isLoading }: { kind: Kind; data?: BoardData; isLoading: boolean }) {
  return (
    <div className="table-scroll">
      <table className="results-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Jinete</th>
            {kind === "ranked" ? (
              <><th>Rating</th><th>Pico</th><th>Partidas</th></>
            ) : (
              <><th>WPM</th><th>Carreras</th><th>Victorias</th></>
            )}
          </tr>
        </thead>
        <tbody>
          {isLoading && (
            <tr><td colSpan={5} className="muted">Cargando…</td></tr>
          )}
          {!isLoading && (data?.rows.length ?? 0) === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                {kind === "ranked"
                  ? "Nadie ha superado las 10 partidas de colocación todavía."
                  : "Aún no hay carreras registradas."}
              </td>
            </tr>
          )}
          {data?.rows.map((row, i) => (
            <tr key={row.username}>
              <td data-label="#"><div className="pos-cell"><RankBadge rank={i + 1} /></div></td>
              <td data-label="Jinete"><span className="rider">{row.username}</span></td>
              {kind === "ranked" ? (
                <>
                  <td data-label="Rating" className="total">{row.rating}</td>
                  <td data-label="Pico">{row.peak_rating}</td>
                  <td data-label="Partidas">{row.matches_played}</td>
                </>
              ) : (
                <>
                  <td data-label="WPM" className="total">{Math.round(row.best_wpm ?? 0)}</td>
                  <td data-label="Carreras">{row.races ?? row.matches ?? 0}</td>
                  <td data-label="Victorias" className="points">{row.wins ?? 0}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
