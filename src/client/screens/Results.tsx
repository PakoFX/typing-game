import { resultRows } from "../lib/resultRows";
import type { RoundEndView } from "../../shared/protocol";
import type { FinishStatus } from "../../shared/scoring";
import { Credits } from "../components/Credits";
import { HorseIcon, RankBadge, RankDelta } from "../components/icons";
import { SaddleNumber, Silks } from "../components/Silks";
import type { RoomModel } from "../state/useRoomConnection";

/**
 * Etiquetas de los estados sin tiempo. Nunca se muestra un 0.0s para quien no
 * terminó: ese centinela era exactamente el bug que ponía al que abandonaba en
 * primer puesto.
 */
const STATUS_LABEL: Record<FinishStatus, string> = {
  finished: "",
  timeout: "Sin tiempo",
  eliminated: "Eliminado",
  disconnected: "Desconectado",
  dnf: "Abandonó",
};

export function Results({ room, end, onLobby }: {
  room: RoomModel;
  end: RoundEndView;
  onLobby: () => void;
}) {
  const byColor = new Map(room.players.map((p) => [p.slot, p.color]));
  const rows = resultRows(end);
  const isOwner = room.players.find((p) => p.slot === room.mySlot)?.isOwner ?? false;

  return (
    <div className="results">
      <header className="results-head">
        <p className="eyebrow">{end.hasNextRound ? "Fin de carrera" : "Fin de la jornada"}</p>
        <h2>{end.hasNextRound ? "Llegada" : "Clasificación final"}</h2>
      </header>

      {end.hasNextRound && <PhotoFinish end={end} byColor={byColor} />}

      <div className="table-scroll">
        <table className="results-table">
          <thead>
            <tr>
              <th>Pos.</th><th>Jinete</th><th>WPM</th><th>Tiempo</th>
              <th>Prec.</th><th>Errores</th><th>Ronda</th><th>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ slot, rank, nickname, standing, result: r }) => {
              const finished = r?.status === "finished" && r.finishMs !== null;
              return (
                <tr key={slot} className={slot === room.mySlot ? "me" : ""}>
                  <td data-label="Pos.">
                    <div className="pos-cell">
                      <RankBadge rank={rank} />
                      {rows.length > 1 && standing && (
                        <RankDelta delta={standing.rankDelta} />
                      )}
                    </div>
                  </td>
                  <td data-label="Jinete">
                    <span className="rider">
                      <Silks slot={slot} color={byColor.get(slot) ?? "#91a396"} size={20} />
                      {nickname}
                    </span>
                  </td>
                  <td data-label="WPM">{finished ? r.wpm : "—"}</td>
                  <td data-label="Tiempo" className={finished ? "" : "dnf"}>
                    {finished ? `${(r.finishMs! / 1000).toFixed(1)}s` : r ? STATUS_LABEL[r.status] : "—"}
                  </td>
                  <td data-label="Prec.">{finished ? `${Math.round(r.accuracy * 100)}%` : "—"}</td>
                  <td data-label="Errores" className="errors">{r?.errors ?? "—"}</td>
                  <td data-label="Ronda" className="points">{r ? "+" + r.points : "—"}</td>
                  <td data-label="Total" className="total">{standing?.totalPoints ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="results-actions">
        {end.hasNextRound ? (
          room.ranked ? <p className="muted">Esperando la siguiente carrera…</p> : isOwner ? (
            <button className="btn btn-primary btn-lg" onClick={() => room.send({ t: "start" })}>Siguiente carrera</button>
          ) : (
            <p className="muted">Esperando a que el anfitrión dé salida a la siguiente…</p>
          )
        ) : (
          <button className="btn btn-primary btn-lg" onClick={onLobby}>Volver al lobby</button>
        )}
      </div>

      <Credits />
    </div>
  );
}

function PhotoFinish({ end, byColor }: { end: RoundEndView; byColor: Map<number, string> }) {
  return (
    <div className="photo-finish">
      {end.results.slice(0, 4).map((r) => {
        const finished = r.status === "finished" && r.finishMs !== null;
        const lider = end.results.find((x) => x.finishMs !== null)?.finishMs ?? 1;
        // Cuanto más tarde llegó, más atrás queda en la foto.
        const atras = finished ? Math.min(58, ((r.finishMs! - lider) / lider) * 110) : 62;
        return (
          <div className="pf-row" key={r.slot} style={{ paddingLeft: `calc(74% - ${atras}%)` }}>
            <SaddleNumber slot={r.slot} color={byColor.get(r.slot) ?? "#91a396"} />
            <HorseIcon slot={r.slot} size={26} />
            <span className="pf-name">{r.nickname}</span>
          </div>
        );
      })}
    </div>
  );
}
