import { useEffect } from "react";
import type { PowerKind } from "../../shared/protocol";
import { STREAK_FOR_POWER } from "../../shared/protocol";
import { feel } from "../engine/feel";
import type { RoomModel } from "../state/useRoomConnection";
import { Drop, Shield } from "./icons";

/**
 * Los poderes se usan con Enter y Mayús+Enter: están en el mismo sitio en
 * cualquier teclado y nunca forman parte de una frase.
 */
export function PowerBar({ room, typing }: { room: RoomModel; typing: boolean }) {
  const { send, mySlot, power } = room;
  const me = room.tick.get(mySlot);
  const ready = Boolean(me?.charge && !me.done);

  useEffect(() => {
    if (!ready || !typing) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.repeat || e.isComposing) return;
      e.preventDefault();
      send({ t: "power", kind: e.shiftKey ? "shield" : "mud" });
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [ready, typing, send]);

  useEffect(() => {
    if (power?.to === mySlot && power.kind === "mud" && !power.blocked) feel.tropiezo();
  }, [power, mySlot]);

  const button = (kind: PowerKind, disabled: boolean, label: string, keys: string, icon: React.ReactNode) => (
    <button className={`btn power${disabled ? "" : " power-ready"}`} disabled={disabled}
      // Sin esto el toque le quita el foco al texto y cierra el teclado del celular.
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => send({ t: "power", kind })}>
      {icon} {label} <kbd>{keys}</kbd>
    </button>
  );

  return (
    <div className="powers">
      {button("mud", !ready, "Lodo", "Enter", <Drop size={16} weight="fill" />)}
      {button("shield", !ready || Boolean(me?.shield), "Escudo", "Mayús+Enter", <Shield size={16} weight="fill" />)}
      <p className="power-note" role="status">
        {describePower(room) ?? (ready ? "Poder listo." : `Encadena ${STREAK_FOR_POWER} palabras sin error para ganar un poder.`)}
      </p>
    </div>
  );
}

export function describePower({ power, players, mySlot }: RoomModel): string | null {
  if (!power) return null;
  const name = (slot: number) => players.find((p) => p.slot === slot)?.nickname ?? "Alguien";
  const mine = power.from === mySlot;
  if (power.kind === "shield") return mine ? "Escudo puesto: detiene el siguiente lodo." : null;
  if (power.to === mySlot) {
    return power.blocked ? `Tu escudo detuvo el lodo de ${name(power.from)}.` : `¡${name(power.from)} te echó lodo!`;
  }
  const from = mine ? "Le echaste lodo a" : `${name(power.from)} le echó lodo a`;
  return `${from} ${name(power.to)}${power.blocked ? ", pero traía escudo" : ""}.`;
}
