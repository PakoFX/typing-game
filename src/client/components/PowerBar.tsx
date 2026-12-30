import { useEffect } from "react";
import type { PowerKind } from "../../shared/protocol";
import { MAX_POINTS, POWER_COST } from "../../shared/protocol";
import { mudOn } from "../lib/power";
import { feel } from "../engine/feel";
import type { RoomModel } from "../state/useRoomConnection";
import { Drop, Shield, Storm } from "./icons";

/**
 * Los poderes se usan con Enter, Mayús+Enter y Ctrl+Enter: están en el mismo sitio en
 * cualquier teclado y nunca forman parte de una frase.
 */
export function PowerBar({ room, typing }: { room: RoomModel; typing: boolean }) {
  const { send, mySlot, power } = room;
  const me = room.tick.get(mySlot);
  const points = me && !me.done ? me.points ?? 0 : 0;
  const can = (kind: PowerKind) => points >= POWER_COST[kind] && !(kind === "shield" && me?.shield);
  const ready = can("mud");

  useEffect(() => {
    if (!ready || !typing) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.repeat || e.isComposing) return;
      e.preventDefault();
      send({ t: "power", kind: e.ctrlKey || e.metaKey ? "storm" : e.shiftKey ? "shield" : "mud" });
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [ready, typing, send]);

  useEffect(() => {
    if (mudOn(power, mySlot)?.blocked === false) feel.tropiezo();
  }, [power, mySlot]);

  const button = (kind: PowerKind, label: string, keys: string, icon: React.ReactNode) => (
    <button className={`btn power${can(kind) ? " power-ready" : ""}`} disabled={!can(kind)}
      // Sin esto el toque le quita el foco al texto y cierra el teclado del celular.
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => send({ t: "power", kind })}>
      {icon} {label} <b className="power-cost" aria-label={`cuesta ${POWER_COST[kind]} puntos`}>{POWER_COST[kind]}</b> <kbd>{keys}</kbd>
    </button>
  );

  return (
    <div className="powers">
      <div className="power-points" role="img" aria-label={`${points} de ${MAX_POINTS} puntos`}>
        <span aria-hidden="true">{Array.from({ length: MAX_POINTS }, (_, i) =>
          <i key={i} className={i < points ? "on" : ""} />)}</span>
        <b aria-hidden="true">{points}</b>
      </div>
      {button("mud", "Lodo", "Enter", <Drop size={16} weight="fill" />)}
      {button("shield", "Escudo", "Mayús+Enter", <Shield size={16} weight="fill" />)}
      {button("storm", "Lodo a todos", "Ctrl+Enter", <Storm size={16} weight="fill" />)}
      <p className="power-note" role="status">
        {describePower(room) ?? (ready ? "Úsalos, o sigue juntando." : "Cada palabra sin error te da un punto.")}
      </p>
    </div>
  );
}

export function describePower({ power, players, mySlot }: RoomModel): string | null {
  if (!power) return null;
  const name = (slot: number) => players.find((p) => p.slot === slot)?.nickname ?? "Alguien";
  const mine = power.from === mySlot;
  if (power.kind === "shield") return mine ? "Escudo puesto: detiene el siguiente lodo." : null;
  if (power.kind === "storm") {
    const hit = mudOn(power, mySlot);
    if (hit) return hit.blocked ? `Tu escudo detuvo el lodo de ${name(power.from)}.` : `¡${name(power.from)} les echó lodo a todos!`;
    return mine ? "¡Les echaste lodo a todos!" : `${name(power.from)} les echó lodo a todos.`;
  }
  if (power.to === mySlot) {
    return power.blocked ? `Tu escudo detuvo el lodo de ${name(power.from)}.` : `¡${name(power.from)} te echó lodo!`;
  }
  const from = mine ? "Le echaste lodo a" : `${name(power.from)} le echó lodo a`;
  return `${from} ${name(power.to)}${power.blocked ? ", pero traía escudo" : ""}.`;
}
