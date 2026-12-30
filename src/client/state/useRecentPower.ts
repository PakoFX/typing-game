import { useEffect, useState } from "react";
import type { RoomModel } from "./useRoomConnection";

/** El último poder usado, solo mientras es noticia. */
export function useRecentPower(power: RoomModel["power"], ms: number): RoomModel["power"] {
  const [expired, setExpired] = useState(power);
  useEffect(() => {
    if (!power) return;
    const timer = setTimeout(() => setExpired(power), ms);
    return () => clearTimeout(timer);
  }, [power, ms]);
  return power === expired ? null : power;
}
