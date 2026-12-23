import { useCallback, useEffect, useReducer, useRef } from "react";
import type { ClientMessage } from "../../shared/protocol";
import { RaceSocket, type RoomEntry } from "../engine/RaceSocket";
import { initialRoom, roomReducer } from "./roomReducer";

export type RoomModel = ReturnType<typeof useRoomConnection>;

export function useRoomConnection(entry: RoomEntry) {
  const ref = useRef<RaceSocket | null>(null);
  const [room, dispatch] = useReducer(roomReducer, entry.roomCode, initialRoom);

  useEffect(() => {
    const socket = new RaceSocket({
      ...entry,
      onStatus: (status, detail) => dispatch({ t: "status", status, detail }),
      onMessage: dispatch,
    });
    ref.current = socket;
    socket.connect();
    return () => {
      ref.current = null;
      socket.close();
    };
  }, [entry]);

  const send = useCallback((msg: ClientMessage) => ref.current?.send(msg), []);
  const serverNow = useCallback(() => ref.current?.serverNow() ?? 0, []);
  const canType = useCallback((epoch: number) => ref.current?.canType(epoch) ?? false, []);
  return { ...room, send, serverNow, canType };
}
