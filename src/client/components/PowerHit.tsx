import { useRef } from "react";
import { MUD_MS } from "../../shared/protocol";
import { useRecentPower } from "../state/useRecentPower";
import type { RoomModel } from "../state/useRoomConnection";
import { Drop, Shield } from "./icons";
import { describePower } from "./PowerBar";

const NOTICE_MS = 3500;

/**
 * Lo que se ve encima de la frase. El lodo solo la tapa a quien lo recibe, y solo
 * mientras no puede teclear; los demás leen un aviso en el borde, sin estorbo.
 */
export function PowerHit({ room }: { room: RoomModel }) {
  const mud = useRecentPower(room.power, MUD_MS);
  const notice = useRecentPower(room.power, NOTICE_MS);
  // Cada golpe es otro aviso: la clave reinicia su animación.
  const count = useRef({ power: room.power, n: 0 });
  if (count.current.power !== room.power) count.current = { power: room.power, n: count.current.n + 1 };
  const key = count.current.n;

  if (mud?.kind === "mud" && mud.to === room.mySlot && !mud.blocked) {
    return (
      <div className="mud-hit" key={key} aria-hidden="true">
        <i className="mud-blob" /><i className="mud-blob" /><i className="mud-blob" /><i className="mud-blob" />
        <p><Drop size={30} weight="fill" /> {describePower(room)}</p>
        <span className="mud-time" style={{ animationDuration: `${MUD_MS}ms` }} />
      </div>
    );
  }
  const text = notice && describePower(room);
  if (!text) return null;
  const shielded = notice.kind === "shield" || notice.blocked;
  return (
    <p className={`power-chip${shielded ? " power-chip-shield" : ""}`} key={key} aria-hidden="true">
      {shielded ? <Shield size={16} weight="fill" /> : <Drop size={16} weight="fill" />} {text}
    </p>
  );
}
