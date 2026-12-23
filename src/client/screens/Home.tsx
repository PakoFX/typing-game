import { useEffect, useState } from "react";
import useSWR from "swr";
import type { View } from "../App";
import type { RoomEntry } from "../engine/RaceSocket";
import { Account } from "../components/Account";
import { Retry } from "../components/Retry";
import { Credits } from "../components/Credits";
import { Flag, HorseIcon, Trophy, Warning } from "../components/icons";
import { fetcher, post } from "../lib/api";
import type { Me } from "../lib/me";
import { clearEntryParams, readEntryParams, rememberReferrer } from "../lib/links";

export function Home({ onEnter, onNavigate }: {
  onEnter: (entry: RoomEntry) => void;
  onNavigate: (view: View) => void;
}) {
  const { data: me, mutate, error } = useSWR<Me>("/api/auth/me", fetcher<Me>);

  // Enlaces que llevan directo a otra pantalla.
  useEffect(() => {
    const { watchCode, daily } = readEntryParams();
    if (!watchCode && !daily) return;
    clearEntryParams();
    if (watchCode) onEnter({ roomCode: watchCode, name: "", create: false, watch: true });
    else onNavigate("daily");
  }, []);

  return (
    <div className="home">
      <header className="brand">
        <HorseIcon size={46} color="#ffb43c" />
        <h1>TypeRacer<br /><span>Caballos</span></h1>
        <p className="tagline">Programa de la jornada</p>
      </header>

      {error && <Retry error={error} retry={() => void mutate()} />}
      <RoomEntryForm me={me} onEnter={onEnter} />

      <section className="panel">
        <div className="card-title"><h2>Otras pruebas</h2></div>
        <div className="row" style={{ marginTop: 0 }}>
          <button className="btn" onClick={() => onNavigate("daily")}>
            <Flag size={15} weight="fill" /> Reto del día
          </button>
          <button className="btn btn-ghost" onClick={() => onNavigate("solo")}>Contrarreloj</button>
          <button className="btn btn-ghost" onClick={() => onNavigate("ranked")}>
            <Trophy size={15} weight="fill" /> Ranked
          </button>
          <button className="btn btn-ghost" onClick={() => onNavigate("boards")}>Clasificaciones</button>
          {me?.user && (
            <>
              <button className="btn btn-ghost" onClick={() => onNavigate("stable")}>Establo</button>
              <button className="btn btn-ghost" onClick={() => onNavigate("profile")}>Mi ficha</button>
            </>
          )}
        </div>
      </section>

      <Account me={me} refresh={mutate} />
      <Credits />
    </div>
  );
}

function RoomEntryForm({ me, onEnter }: {
  me?: Me;
  onEnter: (entry: RoomEntry) => void;
}) {
  const [nickname, setNickname] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [roomError, setRoomError] = useState<string | null>(null);
  // Un enlace de invitación rellena el código; uno de referido se guarda para
  // atribuir el alta aunque la persona tarde en registrarse.
  useEffect(() => {
    const { roomCode, referrer } = readEntryParams();
    if (roomCode) setJoinCode(roomCode);
    if (referrer) rememberReferrer(referrer);
  }, []);

  const displayName = nickname.trim() || me?.user?.username || "";

  async function createRoom() {
    setRoomError(null);
    if (!displayName) return setRoomError("Ponte un nombre antes de salir a la pista.");
    try {
      const { roomCode } = await post<{ roomCode: string }>("/api/rooms", {});
      onEnter({ roomCode, name: displayName, create: true });
    } catch (err) {
      setRoomError((err as Error).message);
    }
  }

  function joinRoom(watch = false) {
    setRoomError(null);
    if (!displayName && !watch) return setRoomError("Ponte un nombre antes de salir a la pista.");
    const roomCode = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(roomCode)) return setRoomError("El código de sala son 6 caracteres.");
    onEnter({ roomCode, name: displayName, create: false, watch });
  }

  return (
    <section className="panel">
      <div className="card-title">
        <h2>Tu montura</h2>
        <span className="of">{me?.user ? me.user.username : "invitado"}</span>
      </div>

      <label className="field">
        <span>Nombre en el programa</span>
        <input className="input" placeholder={me?.user?.username ?? "Ej. Relámpago"}
               maxLength={15} value={nickname}
               onChange={(e) => setNickname(e.target.value)} />
      </label>

      <button className="btn btn-primary btn-lg" onClick={createRoom}>Abrir una sala</button>

      <div className="divider"><span>o entra con un código</span></div>

      <div className="row">
        <input aria-label="Código de sala" className="input code-input" placeholder="ABC123" maxLength={6}
               value={joinCode}
               onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
               onKeyDown={(e) => e.key === "Enter" && joinRoom()} />
        <button className="btn" onClick={() => joinRoom()}>Entrar</button>
        <button className="btn btn-ghost" onClick={() => joinRoom(true)}>Mirar</button>
      </div>

      {roomError && <p className="error"><Warning size={15} weight="fill" /> {roomError}</p>}

      {!me?.user && (
        <p className="hint">
          Puedes correr como invitado sin registrarte. Para guardar récords,
          salir en las clasificaciones y jugar rankeds hace falta cuenta.
        </p>
      )}
    </section>
  );
}
