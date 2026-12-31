import { useEffect, useState } from "react";
import useSWR from "swr";
import type { RoomEntry } from "../engine/RaceSocket";
import { ApiError, fetcher, post } from "../lib/api";
import type { Me } from "../lib/me";
import { setInRoom, useFriends } from "../state/useFriends";
import { PasswordInput } from "./AccessPicker";
import { Users } from "./icons";

/**
 * Siempre montado: mantiene la lista de amigos al día en cualquier pantalla.
 * Dentro de una sala no se enseña nada, para no tapar la carrera; la invitación
 * espera a que se salga.
 */
export function InviteBanner({ inRoom, onEnter }: { inRoom: boolean; onEnter: (entry: RoomEntry) => void }) {
  const { data: me } = useSWR<Me>("/api/auth/me", fetcher);
  const username = me?.user?.username;
  const { data, mutate } = useFriends({ enabled: !!username, poll: true });

  useEffect(() => {
    setInRoom(inRoom);
    if (username) void mutate();
  }, [inRoom, username]);

  const invite = data?.invites[0];
  if (!username || inRoom || !invite) return null;
  return <Invite key={`${invite.from}:${invite.room}`} invite={invite} username={username} onEnter={onEnter} refresh={() => void mutate()} />;
}

function Invite({ invite, username, onEnter, refresh }: {
  invite: { from: string; room: string }; username: string; onEnter: (entry: RoomEntry) => void; refresh: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const dismiss = () => post("/api/friends/dismiss", { username: invite.from }).then(refresh, () => {});
  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await post("/api/rooms/enter", { room: invite.room, password: asking ? password.trim() : undefined });
      void dismiss();
      onEnter({ roomCode: invite.room, name: username, create: false });
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.reason === "password_required") return setAsking(true);
      setError((err as Error).message);
    }
  }

  return (
    <aside className="invite-banner" role="status">
      <p><Users size={17} weight="fill" /> <span><b>{invite.from}</b> te invita a su sala</span></p>
      <form onSubmit={(e) => { e.preventDefault(); void accept(); }}>
        {asking && <PasswordInput value={password} onChange={setPassword} autoFocus />}
        <button className="btn btn-sm btn-primary" disabled={busy || (asking && !password.trim())}>Entrar</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void dismiss()}>Ahora no</button>
      </form>
      {error && <p className="error">{error}</p>}
    </aside>
  );
}
