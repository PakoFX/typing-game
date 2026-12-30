import { Warning } from "./components/icons";
import type { RoomEntry } from "./engine/RaceSocket";
import { Lobby } from "./screens/Lobby";
import { Race } from "./screens/Race";
import { Results } from "./screens/Results";
import { Watch } from "./screens/Watch";
import { useRoomConnection } from "./state/useRoomConnection";

export function RoomSession({ entry, onExit }: { entry: RoomEntry; onExit: () => void }) {
  const room = useRoomConnection(entry);
  function leave() {
    room.send({ t: "leave" });
    onExit();
  }

  if (room.status !== "open") {
    const message = room.status === "connecting" ? "Conectando…"
      : room.status === "reconnecting" ? "Sin conexión. Reconectando…" : "Conexión cerrada.";
    return (
      <div className="banner" role="status">
        <Warning size={16} weight="fill" /> {room.error || message}
        <button className="btn btn-ghost" onClick={leave}>Salir</button>
      </div>
    );
  }

  return (
    <>
      {room.error && <div className="banner" role="alert">{room.error}
        <button className="btn btn-ghost" onClick={leave}>Volver</button>
      </div>}
      {room.watching && !room.lastRound ? <Watch room={room} onLeave={leave} /> :
      room.round && room.official ? (
        <Race key={room.round.startAt} room={room} round={room.round}
          official={room.official} onGiveUp={() => room.send({ t: "giveUp" })} onLeave={leave} />
      ) : room.lastRound ? (
        <Results room={room} end={room.lastRound} onLeave={leave} />
      ) : room.phase === "scoring" ? (
        <p role="status">Calculando resultados…</p>
      ) : (
        <Lobby room={room} onLeave={leave} />
      )}
    </>
  );
}
