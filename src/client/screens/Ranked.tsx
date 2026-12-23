import { useRankedQueue } from "../state/useRankedQueue";
import { Credits } from "../components/Credits";
import { Trophy, Warning } from "../components/icons";

export function Ranked({ onMatched, onBack }: {
  onMatched: (roomCode: string) => void;
  onBack: () => void;
}) {
  const { join, leave, waiting, error, leaving, leaveFailed, cancel } = useRankedQueue(onMatched);
  const inQueue = waiting !== null;

  return (
    <div className="ranked">
      <div className="card-title"><h2>Ranked</h2></div>

      <section className="panel">
        {inQueue ? (
          <div className="queue-state">
            <div className="stat-value hot">{waiting}</div>
            <div className="stat-label">en cola</div>
            <p className="muted" style={{ marginTop: 16 }}>
              Buscando rivales de nivel parecido. Se arranca con 3. Si tardas más de
              45 segundos, vale con 2.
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
