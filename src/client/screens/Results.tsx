import { resultRows } from "../lib/resultRows";
import type { PlayerView, RoundEndView } from "../../shared/protocol";
import type { FinishStatus } from "../../shared/scoring";
import { Credits } from "../components/Credits";
import { DeviceMark, HorseIcon, RankBadge, RankDelta } from "../components/icons";
import { RoundActions } from "../components/RoundActions";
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

export function Results({ room, end, onLeave }: {
  room: RoomModel;
  end: RoundEndView;
  onLeave: () => void;
}) {
  const byColor = new Map(room.players.map((p) => [p.slot, p.color]));
  const rows = resultRows(end);

  return (
    <div className="results">
      <header className="results-head">
        <p className="eyebrow">{end.hasNextRound ? "Fin de carrera" : "Fin de la jornada"}</p>
        <h2>{room.daily ? "Reto del día" : end.hasNextRound ? "Llegada" : "Clasificación final"}</h2>
      </header>

      {end.walkover != null && (
        <p className="points" role="status">
          {end.walkover === room.mySlot ? "Ganaste: tus rivales se fueron."
            : `${rows.find((r) => r.slot === end.walkover)?.nickname} ganó: sus rivales se fueron.`}
        </p>
      )}

      {end.hasNextRound && <PhotoFinish end={end} players={room.players} />}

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
                      <DeviceMark device={room.players.find((p) => p.slot === slot)?.device ?? null} />
                    </span>
                  </td>
                  <td data-label="WPM">{finished ? r.wpm : "—"}</td>
                  <td data-label="Tiempo" className={finished ? "" : "dnf"}>
                    {finished ? `${(r.finishMs! / 1000).toFixed(1)}s` : !r ? "—" : slot === end.walkover ? "Sin rivales" : STATUS_LABEL[r.status]}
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
        <RoundActions room={room} end={end} onLeave={onLeave} />
      </div>

      <Credits />
    </div>
  );
}

function PhotoFinish({ end, players }: { end: RoundEndView; players: PlayerView[] }) {
  const bySlot = new Map(players.map((p) => [p.slot, p]));
  return (
    <div className="photo-finish">
      {end.results.slice(0, 4).map((r) => {
        const finished = r.status === "finished" && r.finishMs !== null;
        const lider = end.results.find((x) => x.finishMs !== null)?.finishMs ?? 1;
        // Cuanto más tarde llegó, más atrás queda en la foto.
        const atras = finished ? Math.min(58, ((r.finishMs! - lider) / lider) * 110) : 62;
        return (
          <div className="pf-row" key={r.slot} style={{ paddingLeft: `calc(74% - ${atras}%)` }}>
            <SaddleNumber number={players.findIndex((p) => p.slot === r.slot) + 1} color={bySlot.get(r.slot)?.color ?? "#91a396"} />
            <HorseIcon slot={r.slot} size={26} mount={bySlot.get(r.slot)?.mount} hat={bySlot.get(r.slot)?.hat}
              tint={bySlot.get(r.slot)?.tint ? bySlot.get(r.slot)!.color : undefined} />
            <span className="pf-name">{r.nickname}</span>
          </div>
        );
      })}
    </div>
  );
}
