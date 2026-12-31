import { useState } from "react";
import useSWR from "swr";
import type { FriendTie, RoomAccess } from "../../shared/protocol";
import { fetcher, post } from "../lib/api";
import { UserPlus, Users, X } from "./icons";
import { Retry } from "./Retry";

interface FriendsData {
  friends: { username: string; room: { code: string; access: RoomAccess; joinable: boolean } | null }[];
  incoming: string[];
  outgoing: string[];
}

export function Friends({ onEnter }: { onEnter: (code: string, watch: boolean) => void }) {
  const { data, error, mutate } = useSWR<FriendsData>("/api/friends", fetcher, { refreshInterval: 15_000 });
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);

  async function run(action: () => Promise<string | null>) {
    try {
      const text = await action();
      setNotice(text ? { text, bad: false } : null);
    } catch (err) {
      setNotice({ text: (err as Error).message, bad: true });
    }
    await mutate();
  }
  const add = (username: string) => run(async () => {
    const res = await post<{ username: string; friends: boolean }>("/api/friends/add", { username });
    setName("");
    return res.friends ? `${res.username} y tú ya son amigos.` : `Solicitud enviada a ${res.username}.`;
  });
  const remove = (username: string) => run(async () => { await post("/api/friends/remove", { username }); return null; });
  const unfriend = (username: string) => { if (confirm(`¿Quitar a ${username} de tus amigos?`)) void remove(username); };

  return (
    <section className="panel">
      <div className="card-title">
        <h2>Amigos</h2>
        {!!data?.incoming.length && <span className="of friend-alert">{data.incoming.length} por contestar</span>}
      </div>
      {error && !data && <Retry error={error} retry={() => void mutate()} />}

      <form className="row friend-add" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void add(name); }}>
        <input className="input" aria-label="Usuario de tu amigo" placeholder="Usuario de tu amigo" maxLength={15}
          value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" disabled={!name.trim()}><UserPlus size={15} /> Agregar</button>
      </form>
      {notice && <p className={notice.bad ? "error" : "hint"} role="status">{notice.text}</p>}

      {data && (
        <ul className="room-list">
          {data.incoming.map((username) => (
            <li key={username}>
              <p className="room-info"><b>{username}</b> <span className="muted">quiere ser tu amigo</span></p>
              <button className="btn btn-sm btn-primary" onClick={() => void add(username)}>Aceptar</button>
              <button className="btn btn-sm btn-ghost" onClick={() => void remove(username)}>Rechazar</button>
            </li>
          ))}
          {data.friends.map(({ username, room }) => (
            <li key={username}>
              <p className="room-info"><b>{username}</b> {room && (
                <span className="tag tag-friend">{room.joinable ? "en una sala" : "corriendo"}</span>)}</p>
              {room && <button className={`btn btn-sm${room.joinable ? " btn-primary" : ""}`}
                onClick={() => onEnter(room.code, !room.joinable)}>{room.joinable ? "Unirme" : "Mirar"}</button>}
              <button className="btn btn-sm btn-ghost" aria-label={`Quitar a ${username}`} title="Quitar"
                onClick={() => unfriend(username)}><X size={14} /></button>
            </li>
          ))}
          {data.outgoing.map((username) => (
            <li key={username}>
              <p className="room-info">{username} <span className="muted">no ha contestado</span></p>
              <button className="btn btn-sm btn-ghost" onClick={() => void remove(username)}>Cancelar</button>
            </li>
          ))}
        </ul>
      )}
      {data && !data.friends.length && !data.incoming.length && !data.outgoing.length && (
        <p className="muted">Agrega a alguien por su usuario. También puedes hacerlo desde una sala.</p>
      )}
    </section>
  );
}

/** Junto a cada participante con cuenta. Se pide por su lugar: el apodo puede no ser su usuario. */
export function AddFriendButton({ room, ranked, slot, nickname }: {
  room: string; ranked: boolean; slot: number; nickname: string;
}) {
  // Todos los botones de la sala comparten esta consulta: SWR la hace una sola vez.
  const { data, error, mutate } = useSWR<{ ties: Record<number, FriendTie> }>(
    `/api/friends/room?room=${room}${ranked ? "&ranked=1" : ""}`, fetcher, { refreshInterval: 5000 });
  const [failure, setFailure] = useState<string | null>(null);
  if (failure) return <span className="muted friend-result" role="status">{failure}</span>;
  // Hasta saberlo no se ofrece agregar a quien quizá ya es de tus amigos.
  if (!data && !error) return null;

  const tie = data?.ties[slot];
  if (tie === "friends") return <span className="friend-result is-friend" title="Son amigos"><Users size={15} weight="fill" /> Amigos</span>;
  if (tie === "outgoing") return <span className="muted friend-result">Solicitud enviada</span>;
  const label = tie === "incoming" ? `Aceptar la solicitud de ${nickname}` : `Agregar a ${nickname} a tus amigos`;
  return (
    <button className={`btn btn-sm ${tie === "incoming" ? "btn-primary" : "btn-ghost"}`} aria-label={label} title={label}
      onClick={async () => {
        try {
          await post("/api/friends/add", { room, ranked, slot });
          await mutate();
        } catch (err) {
          setFailure((err as Error).message);
        }
      }}><UserPlus size={15} />{tie === "incoming" && " Aceptar"}</button>
  );
}
