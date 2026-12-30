import useSWR from "swr";
import type { DailyBoard, RoundEndView } from "../../shared/protocol";
import { fetcher } from "../lib/api";
import { formatDay, seconds } from "../lib/format";
import { dailyUrl } from "../lib/links";
import type { RoomModel } from "../state/useRoomConnection";
import { ShareButton } from "./ShareButton";

interface Props {
  room: RoomModel;
  end: RoundEndView;
  onLeave: () => void;
}

/** Qué se puede hacer al terminar una carrera, según la sala y quién seas. */
export function RoundActions({ room, end, onLeave }: Props) {
  const isOwner = room.players.find((p) => p.slot === room.mySlot)?.isOwner ?? false;

  if (end.hasNextRound) {
    if (room.ranked) return <p className="muted">Esperando la siguiente carrera…</p>;
    if (!isOwner) return <p className="muted">Esperando a que el anfitrión dé salida a la siguiente…</p>;
    return (
      <button className="btn btn-primary btn-lg" onClick={() => room.send({ t: "start" })}>Siguiente carrera</button>
    );
  }

  return (
    <>
      {room.daily ? <DailyActions room={room} end={end} /> : !room.ranked && (isOwner ? (
        <button className="btn btn-primary btn-lg" onClick={() => room.send({ t: "rematch" })}>Revancha</button>
      ) : (
        <p className="muted">El anfitrión puede pedir la revancha.</p>
      ))}
      {room.ranked || room.daily || room.watching ? (
        <button className="btn btn-ghost btn-lg" onClick={onLeave}>Salir</button>
      ) : (
        <button className="btn btn-ghost btn-lg" onClick={() => room.send({ t: "toLobby" })}>Volver a la sala</button>
      )}
    </>
  );
}

function DailyActions({ room, end }: Omit<Props, "onLeave">) {
  // El resultado se escribe un momento después de llegar: se vuelve a preguntar.
  const { data } = useSWR<DailyBoard>("/api/daily", fetcher<DailyBoard>, { refreshInterval: 2500 });
  const mine = end.results.find((r) => r.slot === room.mySlot);
  const finished = mine?.status === "finished" && mine.finishMs !== null;
  const place = data?.mine?.place;
  const text = finished && data
    ? `Caballos · Reto del ${formatDay(data.day)}\n${mine.wpm} WPM · ${seconds(mine.finishMs!)} · ${Math.round(mine.accuracy * 100)}% de precisión`
    : "";

  return (
    <>
      {place && <p role="status">Vas en el puesto <strong>{place}</strong> de hoy.</p>}
      <button className="btn btn-primary btn-lg" onClick={() => room.send({ t: "rematch" })}>Intentar otra vez</button>
      {text && <ShareButton text={text} url={dailyUrl()} label="Compartir resultado" />}
    </>
  );
}
