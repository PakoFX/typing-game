import { CATEGORY_NAMES } from "../lib/format";
import { useMemo } from "react";
import type { OfficialTyping, RoundView } from "../../shared/protocol";
import { charsOf } from "../../shared/typing-rules";
import { computeWpm } from "../../shared/wpm";
import { Chat } from "../components/Chat";
import { LastCall } from "../components/LastCall";
import { Phrase } from "../components/Phrase";
import { Track } from "../components/Track";
import { PowerGuide } from "../components/PowerGuide";
import { PowerHit } from "../components/PowerHit";
import { PowerBar } from "../components/PowerBar";
import { rivalMarkers } from "../lib/markers";
import { Skull } from "../components/icons";
import { useRaceClock } from "../state/useRaceClock";
import { useRecentPower } from "../state/useRecentPower";
import { useRaceInput } from "../state/useRaceInput";
import type { RoomModel } from "../state/useRoomConnection";

interface Props {
  room: RoomModel;
  round: RoundView;
  official: OfficialTyping;
  onGiveUp: () => void;
  onLeave: () => void;
}

export function Race({ room, round, official, onGiveUp, onLeave }: Props) {
  const { elapsed, countdown, running, remaining } =
    useRaceClock(round.startAt, room.serverNow, room.settings.timeLimitSeconds);
  const { hiddenRef, chatRef, typing, hit, flash, mode, focusTyping, focusChat, sendChat } =
    useRaceInput(room, round, official, running, elapsed);
  const guide = room.settings.powers && round.round === 1;
  const lanePower = useRecentPower(room.power, 2500);
  const maxLives = room.settings.mode === "vidas" ? round.lives : 0;
  const markers = useMemo(() => rivalMarkers(room), [room.tick, room.players, room.mySlot]);
  const liveWpm = running ? computeWpm(typing.index, Math.max(1, elapsed())) : 0;

  return (
    <div className="race">
      {flash && <div className="flash" aria-hidden="true" />}

      <header className="race-head">
        <div>
          <p className="eyebrow">Carrera {round.round} de {round.totalRounds}</p>
          <h2>{CATEGORY_NAMES[room.settings.category] ?? room.settings.category}</h2>
        </div>
        <div className="race-tools">
          <div className="live-wpm">
            {liveWpm}
            <small>wpm</small>
          </div>
          {remaining !== null && running && (
            <div className="live-wpm">
              <span className="timer">{remaining}</span>
              <small>seg</small>
            </div>
          )}
          <button className="btn btn-danger btn-sm" onClick={onGiveUp} disabled={!running || typing.done}>
            <Skull size={14} weight="fill" /> Rendirse
          </button>
          <button className="btn btn-ghost btn-sm" onClick={onLeave}>Salir</button>
        </div>
      </header>

      {countdown !== null && (
        <div className={`countdown${guide ? " countdown-guide" : ""}`}>
          {guide && <PowerGuide />}
          <div className="countdown-gate" role="status" aria-live="assertive">
            <div className="countdown-num" key={countdown}>{countdown}</div>
            <div className="countdown-label">En los cajones</div>
          </div>
        </div>
      )}

      <Track
        players={room.players}
        tick={room.tick}
        textLength={charsOf(round.text).length}
        mySlot={room.mySlot}
        maxLives={maxLives}
        power={lanePower}
      />

      <section className="typing-area">
        {room.settings.powers && <PowerHit room={room} />}
        <div className="phrase-box">
          <Phrase text={round.text} index={typing.index} state={typing.state}
            markers={markers} hit={hit} onFocusInput={focusTyping} />
          <LastCall room={room} />
        </div>
        <input
          ref={hiddenRef} readOnly={!running} className="hidden-input" onFocus={focusTyping}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          aria-label="Escribe la frase" aria-describedby="phrase typing-hint"
        />
        <span role="status" className="sr-only">
          Errores {typing.errors}. {typing.done
            ? typing.outcome === "finished" ? "Meta" : typing.outcome === "eliminated" ? "Eliminado" : "Te rendiste"
            : typing.state === "tripped" ? "Tropiezo" : ""}
        </span>
        <p className="typing-hint" id="typing-hint">
          {mode === "chat"
            ? <>Hablando por el chat · <kbd>Esc</kbd> vuelve a la carrera</>
            : <>{typing.done && !typing.outcome && "Te rendiste. "}{typing.done && "Esperando a los demás · "}<kbd>Tab</kbd> para hablar</>}
        </p>
      </section>

      {room.settings.powers && <PowerBar room={room} typing={running && mode === "typing"} />}

      <Chat
        lines={room.chat}
        active={mode === "chat"}
        inputRef={chatRef}
        onSend={sendChat}
        onFocus={focusChat}
        onLeave={focusTyping}
        hint="Escribe y pulsa Enter"
      />
    </div>
  );
}
