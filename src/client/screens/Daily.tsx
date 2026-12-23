import { useState } from "react";
import useSWR from "swr";
import type { DailyBoard } from "../../shared/protocol";
import { Credits } from "../components/Credits";
import { Flag, RankBadge } from "../components/icons";
import { Retry } from "../components/Retry";
import { fetcher, post } from "../lib/api";
import { formatDay, seconds } from "../lib/format";

export function Daily({ onStart, onBack }: { onStart: (roomCode: string) => void; onBack: () => void }) {
  const { data, error, mutate } = useSWR<DailyBoard>("/api/daily", fetcher<DailyBoard>);
  const [failure, setFailure] = useState<Error>();
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setFailure(undefined);
    try {
      onStart((await post<{ roomCode: string }>("/api/rooms")).roomCode);
    } catch (err) {
      setFailure(err as Error);
      setBusy(false);
    }
  }

  return (
    <div className="boards">
      <div className="card-title">
        <h2>Reto del día</h2>
        {data && <span className="of">{formatDay(data.day)}</span>}
      </div>
      <section className="panel">
        <p>La misma frase para todos, nueva cada medianoche. Cuenta tu mejor intento.</p>
        {data?.mine && (
          <p>Vas en el puesto <strong>{data.mine.place}</strong> con {seconds(data.mine.finishMs)} ({Math.round(data.mine.wpm)} WPM).</p>
        )}
        <p className="hint">Sin cuenta puedes correrlo, pero no apareces en la tabla.</p>
      </section>

      {(failure ?? error) && <Retry error={failure ?? error} retry={() => void (failure ? start() : mutate())} />}
      <div className="lobby-actions">
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={start}>
          <Flag size={16} weight="fill" /> {data?.mine ? "Mejorar mi tiempo" : "Correr el reto"}
        </button>
      </div>

      {data && <Table board={data} />}
      <div className="results-actions">
        <button className="btn btn-ghost btn-lg" onClick={onBack}>Volver</button>
      </div>
      <Credits />
    </div>
  );
}

function Table({ board }: { board: DailyBoard }) {
  if (board.rows.length === 0) return <p className="muted center">Nadie lo ha corrido hoy. Puedes ser quien abra la tabla.</p>;
  return (
    <div className="table-scroll" style={{ marginTop: 18 }}>
      <table className="results-table">
        <thead><tr><th>#</th><th>Jinete</th><th>Tiempo</th><th>WPM</th><th>Prec.</th><th>Intentos</th></tr></thead>
        <tbody>
          {board.rows.map((row, i) => (
            <tr key={row.username}>
              <td data-label="#"><div className="pos-cell"><RankBadge rank={i + 1} /></div></td>
              <td data-label="Jinete"><span className="rider">{row.username}</span></td>
              <td data-label="Tiempo" className="total">{seconds(row.finishMs)}</td>
              <td data-label="WPM">{Math.round(row.wpm)}</td>
              <td data-label="Prec.">{Math.round(row.accuracy * 100)}%</td>
              <td data-label="Intentos">{row.attempts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
