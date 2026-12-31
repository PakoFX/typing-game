import { memo, useEffect, useRef, useState } from "react";
import { CROWD } from "../../shared/constants";
import { raceOrder, visibleLanes } from "../lib/pack";
import type { PlayerView, TickPlayer } from "../../shared/protocol";
import type { RoomModel } from "../state/useRoomConnection";
import { mudOn } from "../lib/power";
import { Crown, DeviceMark, Drop, Fire, Flag, HorseIcon, Lives, Robot, Shield, Skull } from "./icons";
import { SaddleNumber, Silks } from "./Silks";

/** Sin avanzar este tiempo, la montura se para. Da para teclear despacio sin que se trabe. */
const REST_MS = 900;
/** Cada cuánto cambian de lugar los carriles: a cada avance no daría tiempo de leerlos. */
const REORDER_MS = 1000;

interface TrackProps {
  players: PlayerView[];
  tick: Map<number, TickPlayer>;
  textLength: number;
  mySlot: number;
  maxLives: number;
  /** Poder recién usado: se señala en el carril de quien lo recibió. */
  power: RoomModel["power"];
}

export const Track = memo(function Track({ players, tick, textLength, mySlot, maxLives, power }: TrackProps) {
  const laneRefs = useRef(new Map<number, HTMLDivElement>());

  const crowd = players.length > CROWD;
  const [all, setAll] = useState(false);
  const order = useRef<{ at: number; people: PlayerView[]; slots: number[] }>({ at: -Infinity, people: [], slots: [] });
  if (crowd && (order.current.people !== players || performance.now() - order.current.at > REORDER_MS)) {
    order.current = { at: performance.now(), people: players, slots: raceOrder(players, tick) };
  }
  const number = new Map(players.map((p, i) => [p.slot, i + 1]));
  const shown = !crowd ? players
    : (all ? order.current.slots : visibleLanes(order.current.slots, mySlot)).map((slot) => players[number.get(slot)! - 1]!);
  const place = order.current.slots.indexOf(mySlot) + 1;

  const strides = useRef(new Map<number, { index: number; rest?: ReturnType<typeof setTimeout> }>());

  useEffect(() => {
    for (const [slot, el] of laneRefs.current) {
      const t = tick.get(slot);
      const p = t && textLength > 0 ? Math.min(1, t.index / textLength) : 0;
      // Se descuenta el ancho del sprite para que no se salga por el poste.
      el.style.left = `calc(${(p * 100).toFixed(2)}% - ${(p * 34).toFixed(1)}px)`;

      const index = t?.index ?? 0;
      const last = strides.current.get(slot);
      if (last && index > last.index) {
        clearTimeout(last.rest);
        el.dataset.run = "";
        strides.current.set(slot, { index, rest: setTimeout(() => delete el.dataset.run, REST_MS) });
      } else if (last?.index !== index) strides.current.set(slot, { index, rest: last?.rest });
    }
  }, [tick, textLength, shown.length, order.current]);
  useEffect(() => () => { for (const { rest } of strides.current.values()) clearTimeout(rest); }, []);

  return (
    <>
    {crowd && (
      <div className="track-head">
        <span>{place > 0 ? <>Vas en el lugar <b>{place}</b> de {players.length}</> : `${players.length} en la pista`}</span>
        <button className="btn btn-sm btn-ghost" onClick={() => setAll(!all)}>{all ? "Ver los cercanos" : "Ver a todos"}</button>
      </div>
    )}
    <div className={`track-list${crowd ? " track-crowd" : ""}${crowd && all ? " track-all" : ""}`}>
      {shown.map((p) => {
        const t = tick.get(p.slot);
        // Fuera de carrera ya no hay racha ni tropiezo que enseñar.
        const state = t?.done ? "normal" : t?.state;
        const eliminated = t?.done && (t?.index ?? 0) < textLength;
        const mud = mudOn(power, p.slot);
        return (
          <div key={p.slot} className={`lane${p.slot === mySlot ? " lane-mine" : ""}${mud && !mud.blocked ? " lane-mud" : ""}`}>
            {/* Dorsal, colores de cuadra y nombre: el orden del programa. */}
            <div className="lane-id">
              <SaddleNumber number={number.get(p.slot)!} color={p.color} />
              <Silks slot={p.slot} color={p.color} size={22} title={`Colores de ${p.nickname}`} />
              <span className="lane-name">
                {p.nickname}
                {p.isOwner && <Crown size={12} weight="fill" className="owner-mark" />}
                <DeviceMark device={p.device} />
                {p.isBot && <Robot size={13} className="bot-mark" aria-label="Bot" />}
                {!p.connected && <span className="lane-offline">fuera</span>}
              </span>
              {maxLives > 0 && <Lives current={t?.lives ?? maxLives} max={maxLives} />}
            </div>

            <div className="lane-strip">
              <div className="lane-finish" aria-hidden="true" />
              {mud && (
                <span className={`lane-hit${mud.blocked ? " lane-hit-blocked" : ""}${
                  (t?.index ?? 0) < textLength / 2 ? " lane-hit-right" : ""}`} aria-hidden="true">
                  {mud.blocked ? <Shield size={13} weight="fill" /> : <Drop size={13} weight="fill" />}
                  <span>{mud.blocked ? "Escudo" : `Lodo de ${players.find((q) => q.slot === mud.from)?.nickname ?? "alguien"}`}</span>
                </span>
              )}
              <div
                className={`lane-horse${state === "nitro" ? " nitro" : ""}${
                  state === "tripped" ? " tripped" : ""
                }`}
                ref={(el) => {
                  if (el) laneRefs.current.set(p.slot, el);
                  else laneRefs.current.delete(p.slot);
                }}
              >
                {eliminated ? (
                  <Skull size={26} weight="fill" color="#5d7064" />
                ) : t?.done ? (
                  <Flag size={26} weight="fill" color={p.color} />
                ) : (
                  <HorseIcon slot={p.slot} size={26} mount={p.mount} hat={p.hat} tint={p.tint ? p.color : undefined} run />
                )}
                {t?.shield && !t.done && <Shield size={13} weight="fill" className="shield-mark" />}
                {state === "nitro" && <Fire size={14} weight="fill" className="nitro-flame" />}
              </div>
            </div>
          </div>
        );
      })}
    </div>
    </>
  );
});
