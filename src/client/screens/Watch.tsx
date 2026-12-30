import { useMemo, useRef } from "react";
import type { RoundView } from "../../shared/protocol";
import { charsOf } from "../../shared/typing-rules";
import { Chat } from "../components/Chat";
import { LastCall } from "../components/LastCall";
import { Phrase } from "../components/Phrase";
import { Track } from "../components/Track";
import { Eye } from "../components/icons";
import { rivalMarkers } from "../lib/markers";
import { useRaceClock } from "../state/useRaceClock";
import { useRecentPower } from "../state/useRecentPower";
import type { RoomModel } from "../state/useRoomConnection";

/** La carrera vista desde la grada: la misma pista, sin caballo propio. */
export function Watch({ room, onLeave }: { room: RoomModel; onLeave: () => void }) {
  const chatRef = useRef<HTMLInputElement>(null);
  return (
    <div className="race">
      <header className="race-head">
        <div>
          <p className="eyebrow"><Eye size={14} weight="fill" /> Desde la grada</p>
          <h2>Sala {room.roomCode}</h2>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onLeave}>Salir</button>
      </header>

      {room.round ? <WatchRound key={room.round.startAt} room={room} round={room.round} /> : (
        <>
          <Track players={room.players} tick={room.tick} textLength={0} mySlot={-1} maxLives={0} power={null} />
          <p className="muted center" role="status">Esperando a que empiece la carrera…</p>
        </>
      )}
      <Chat lines={room.chat} active={false} inputRef={chatRef} />
    </div>
  );
}

function WatchRound({ room, round }: { room: RoomModel; round: RoundView }) {
  const { countdown } = useRaceClock(round.startAt, room.serverNow, room.settings.timeLimitSeconds);
  const power = useRecentPower(room.power, 2500);
  const markers = useMemo(() => rivalMarkers(room), [room.tick, room.players]);
  return (
    <>
      <p className="muted" role="status">
        Carrera {round.round} de {round.totalRounds}
        {countdown !== null && ` · sale en ${countdown}`}
      </p>
      <Track players={room.players} tick={room.tick} textLength={charsOf(round.text).length}
        mySlot={-1} maxLives={room.settings.mode === "vidas" ? round.lives : 0} power={power} />
      <section className="typing-area">
        <div className="phrase-box">
          <Phrase text={round.text} index={-1} markers={markers} onFocusInput={() => {}} />
          <LastCall room={room} />
        </div>
      </section>
    </>
  );
}
