import { useEffect, useState } from "react";
import { countdown } from "../lib/format";
import { useRankedQueue } from "../state/useRankedQueue";
import { Credits } from "../components/Credits";
import { Trophy, Warning } from "../components/icons";

export function Ranked({ onMatched, onBack }: {
  onMatched: (roomCode: string) => void;
  onBack: () => void;
}) {
  const { join, leave, waiting, pairAt, error, leaving, leaveFailed, cancel } = useRankedQueue(onMatched);
  const inQueue = waiting !== null;

  return (
    <div className="ranked">
      <div className="card-title"><h2>Ranked</h2></div>

      <section className="panel">
        {inQueue ? (
          <div className="queue-state">
            <div className="stat-value hot">{waiting}</div>
            <div className="stat-label">en cola</div>
            {pairAt !== null && <PairCountdown at={pairAt} waiting={waiting} />}
            <p className="muted" style={{ marginTop: 16 }}>
              Buscando rivales de nivel parecido. Con 3 jugadores se arranca de inmediato.
            </p>
          </div>
        ) : (
          <>
            <div className="stat-grid">
              <div className="stat"><div className="stat-value">3</div><div className="stat-label">Rondas</div></div>
              <div className="stat"><div className="stat-value">10</div><div className="stat-label">Colocación</div></div>
              <div className="stat"><div className="stat-value">1200</div><div className="stat-label">Rating inicial</div></div>
            </div>
            <p className="hint">
              El servidor elige la categoría y la dificultad.
              Abandonar cuenta como último puesto. El ranked necesita cuenta.
            </p>
          </>
        )}
        {error && <p className="error" role="alert"><Warning size={15} weight="fill" /> {error.message} {inQueue && !leaveFailed && "Reintentando…"} </p>}
      </section>

      <div className="lobby-actions">
        {inQueue ? (
          <button className="btn btn-danger btn-lg" disabled={leaving} onClick={leave}>
            {leaveFailed ? "Reintentar salida" : "Salir de la cola"}
          </button>
        ) : (
          <button className="btn btn-primary btn-lg" onClick={join}>
            <Trophy size={16} weight="fill" /> {error ? "Reintentar" : "Buscar partida"}
          </button>
        )}
        <button className="btn btn-ghost" onClick={() => { void cancel()?.catch(() => {}); onBack(); }}>Volver</button>
      </div>

      <Credits />
    </div>
  );
}

/** Lo que falta para poder arrancar con 2. El tiempo lo manda el servidor. */
function PairCountdown({ at, waiting }: { at: number; waiting: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const left = at - now;

  if (left <= 0) {
    return <p className="queue-ready" role="status">
      {waiting > 1 ? "Armando la carrera…" : "En cuanto llegue un rival, arranca la carrera."}
    </p>;
  }
  return (
    <div className="queue-timer">
      <div className="stat-value" role="timer">{countdown(left)}</div>
      <div className="stat-label">{waiting > 1 ? "para arrancar con 2" : "para que baste un rival"}</div>
    </div>
  );
}
