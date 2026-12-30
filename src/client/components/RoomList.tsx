import useSWR from "swr";
import { MAX_PLAYERS } from "../../shared/constants";
import type { RoomAccess, RoomPhase, RoomSettings } from "../../shared/protocol";
import { fetcher } from "../lib/api";
import { CATEGORY_NAMES, DIFFICULTY_NAMES, MODE_NAMES } from "../lib/format";
import { Eye, Lock, Robot, Users } from "./icons";
import { Retry } from "./Retry";

interface OpenRoom {
  code: string;
  access: RoomAccess;
  host: string;
  people: number;
  bots: number;
  phase: RoomPhase;
  settings: Pick<RoomSettings, "lang" | "category" | "difficulty" | "mode" | "powers">;
  friends: string[];
  joinable: boolean;
}

export function RoomList({ onEnter }: { onEnter: (code: string, watch: boolean) => void }) {
  const { data, error, mutate } = useSWR<{ rooms: OpenRoom[] }>("/api/rooms", fetcher, { refreshInterval: 5000 });
  return (
    <section className="panel">
      <div className="card-title">
        <h2>Salas abiertas</h2>
        {data && <span className="of">{data.rooms.length}</span>}
      </div>
      {error && !data ? <Retry error={error} retry={() => void mutate()} /> : !data ? <p role="status">Buscando salas…</p> :
        data.rooms.length === 0 ? <p className="muted">No hay ninguna ahora. Abre una pública y aparecerá aquí.</p> : (
          <ul className="room-list">
            {data.rooms.map((room) => <RoomRow key={room.code} room={room} onEnter={onEnter} />)}
          </ul>
        )}
    </section>
  );
}

function RoomRow({ room, onEnter }: { room: OpenRoom; onEnter: (code: string, watch: boolean) => void }) {
  const { settings: s } = room;
  // Si quien la organiza es el único amigo dentro, su nombre ya está en la fila.
  const others = room.friends.filter((name) => name !== room.host);
  const full = room.people >= MAX_PLAYERS;
  const rules = [
    CATEGORY_NAMES[s.category] ?? s.category, DIFFICULTY_NAMES[s.difficulty], s.lang === "en" ? "Inglés" : "Español",
    s.mode !== "normal" && MODE_NAMES[s.mode], s.powers && "Poderes",
  ].filter(Boolean).join(" · ");
  return (
    <li>
      <div className="room-info">
        <p className="room-host">
          <b>{room.host}</b>
          {room.access === "password" && <span className="tag"><Lock size={11} weight="fill" /> contraseña</span>}
          {room.access === "friends" && <span className="tag"><Users size={11} weight="fill" /> amigos</span>}
          {others.length < room.friends.length && <span className="tag tag-friend">amistad</span>}
          {others.length > 0 && <span className="tag tag-friend">{others.join(", ")} {others.length > 1 ? "están" : "está"} aquí</span>}
        </p>
        <p className="muted">{rules}</p>
      </div>
      <span className="room-count" aria-label={`${room.people} de ${MAX_PLAYERS} personas`}>
        {room.people}/{MAX_PLAYERS}
        {room.bots > 0 && <small title={`${room.bots} bots`}><Robot size={13} />{room.bots}</small>}
      </span>
      {room.joinable
        ? <button className="btn btn-sm btn-primary" onClick={() => onEnter(room.code, false)}>Entrar</button>
        : <span className="room-busy">{full && room.phase === "lobby" ? "Llena" : "Corriendo"}</span>}
      <button className="btn btn-sm btn-ghost" aria-label={`Mirar la sala de ${room.host}`} title="Mirar"
        onClick={() => onEnter(room.code, true)}><Eye size={15} /></button>
    </li>
  );
}
