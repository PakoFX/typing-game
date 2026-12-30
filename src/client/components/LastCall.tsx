import { useEffect, useState } from "react";
import type { RoomModel } from "../state/useRoomConnection";
import { Skull } from "./icons";

const URGENT_S = 10;

/** Ya llegó alguien: lo que les queda a los demás antes de que se cierre la carrera. */
export function LastCall({ room }: { room: RoomModel }) {
  const { closesAt, serverNow } = room;
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (closesAt === null) return;
    const update = () => setLeft(Math.max(0, Math.ceil((closesAt - serverNow()) / 1000)));
    update();
    const timer = setInterval(update, 200);
    return () => clearInterval(timer);
  }, [closesAt, serverNow]);

  // Los bots no cuentan: si solo faltan ellos, la ronda ya se cerró.
  const racing = room.players.filter((p) => !p.isBot && room.tick.get(p.slot)?.done === false);
  if (closesAt === null || left === 0 || racing.length === 0) return null;

  const mine = racing.some((p) => p.slot === room.mySlot);
  const s = left === 1 ? "queda" : "quedan";
  const who = mine ? `Te ${s}` : racing.length === 1 ? `A ${racing[0]!.nickname} le ${s}` : `A ${racing.length} jinetes les ${s}`;
  return (
    <p className={`last-call${mine ? " last-call-mine" : ""}${left <= URGENT_S ? " last-call-urgent" : ""}`} role="timer">
      <Skull size={16} weight="fill" /> <span>{who} <b>{left}</b> s para morir</span>
    </p>
  );
}
