import useSWR from "swr";
import type { RoomAccess } from "../../shared/protocol";
import { fetcher } from "../lib/api";

export interface Friend {
  username: string;
  /** `busy`: jugando en una sala. */
  status: "online" | "busy" | "offline";
  room: { code: string; access: RoomAccess; joinable: boolean; racing: boolean } | null;
}

export interface FriendsData {
  friends: Friend[];
  incoming: string[];
  outgoing: string[];
  invites: { from: string; room: string }[];
}

let inRoom = false;
/** Cambia lo que ven tus amigos: en línea o jugando. */
export const setInRoom = (value: boolean) => { inRoom = value; };

/**
 * Pedir la lista es también lo que te marca en línea, así que solo una parte de
 * la página la renueva (`poll`); las demás leen el mismo resultado.
 */
export function useFriends({ enabled = true, poll = false } = {}) {
  return useSWR<FriendsData>(enabled ? "/api/friends" : null,
    () => fetcher<FriendsData>(`/api/friends${inRoom ? "?busy=1" : ""}`),
    { refreshInterval: poll ? 10_000 : 0 });
}
