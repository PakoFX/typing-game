import { useEffect, useRef, useState } from "react";
import useSWR, { mutate } from "swr";
import type { View } from "../App";
import type { RoomEntry } from "../engine/RaceSocket";
import { AccessSelect, PasswordInput } from "../components/AccessPicker";
import { Account } from "../components/Account";
import { Friends } from "../components/Friends";
import { RoomList } from "../components/RoomList";
import { Retry } from "../components/Retry";
import { Credits } from "../components/Credits";
import { Flag, HorseIcon, Lock, Trophy, Warning } from "../components/icons";
import { ACCESS_HELP, lastAccess, rememberAccess } from "../lib/access";
import { forgetRoom, lastRoom } from "../lib/last-room";
import { ApiError, fetcher, post } from "../lib/api";
import type { Me } from "../lib/me";
import { clearEntryParams, readEntryParams, rememberReferrer } from "../lib/links";

export function Home({ onEnter, onNavigate }: {
  onEnter: (entry: RoomEntry) => void;
  onNavigate: (view: View) => void;
}) {
  const { data: me, mutate, error } = useSWR<Me>("/api/auth/me", fetcher<Me>);

  const [nickname, setNickname] = useState("");
  const entrance = useEntrance(nickname.trim() || me?.user?.username || "", onEnter);

  // Enlaces que llevan directo a otra pantalla.
  useEffect(() => {
    const { watchCode, daily } = readEntryParams();
    if (!watchCode && !daily) return;
    clearEntryParams();
    if (watchCode) void entrance.enter(watchCode, true);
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
      <RoomEntryForm me={me} nickname={nickname} setNickname={setNickname} entrance={entrance} onEnter={onEnter} />
      <RoomList onEnter={(code, watch) => void entrance.enter(code, watch)} />
      {me?.user && <Friends onEnter={(code, watch) => void entrance.enter(code, watch)} />}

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

      <Account me={me} />
      <Credits />
    </div>
  );
}

function RoomEntryForm({ me, nickname, setNickname, entrance, onEnter }: {
  me?: Me;
  nickname: string;
  setNickname: (name: string) => void;
  entrance: Entrance;
  onEnter: (entry: RoomEntry) => void;
}) {
  const [joinCode, setJoinCode] = useState("");
  const [chosen, setAccess] = useState(lastAccess);
  const [password, setPassword] = useState("");
  // «Solo amigos» recordado, pero sin sesión: con código, que es lo más parecido.
  const access = chosen === "friends" && me && !me.user ? "code" : chosen;
  // Un enlace de invitación rellena el código; uno de referido se guarda para
  // atribuir el alta aunque la persona tarde en registrarse.
  useEffect(() => {
    const { roomCode, referrer } = readEntryParams();
    if (roomCode) setJoinCode(roomCode);
    if (referrer) rememberReferrer(referrer);
  }, []);

  async function createRoom() {
    const name = entrance.nameOrWarn();
    if (!name) return;
    if (access === "password" && !password.trim()) return entrance.warn("Escribe la contraseña de la sala.");
    rememberAccess(access);
    try {
      const { roomCode } = await post<{ roomCode: string }>("/api/rooms", {});
      onEnter({ roomCode, name, create: true, access, password: access === "password" ? password.trim() : undefined });
    } catch (err) {
      entrance.warn((err as Error).message);
    }
  }

  return (
    <section className="panel" id="entrada">
      <div className="card-title">
        <h2>Tu montura</h2>
        <span className="of">{me?.user ? me.user.username : "invitado"}</span>
      </div>

      {entrance.back && !entrance.asking && (
        <div className="go-back">
          <p>Estabas en la sala <b>{entrance.back.code}</b>. Si siguen corriendo, continúas donde ibas.</p>
          <div className="row">
            <button className="btn btn-primary" onClick={() => void entrance.enter(entrance.back!.code, false, undefined, entrance.back!.name || undefined)}>Volver a la sala</button>
            <button className="btn btn-ghost" onClick={entrance.forget}>Quitar aviso</button>
          </div>
        </div>
      )}

      {entrance.asking && <PasswordPrompt key={entrance.asking.code} entrance={entrance} />}

      <label className="field">
        <span>Nombre en el programa</span>
        <input className="input" placeholder={me?.user?.username ?? "Ej. Relámpago"}
               maxLength={15} value={nickname}
               onChange={(e) => setNickname(e.target.value)} />
      </label>

      <div className="field">
        <span>Quién puede entrar a tu sala</span>
        <div className="row access-row">
          <AccessSelect value={access} hasAccount={!!me?.user} onChange={setAccess} />
          {access === "password" && <PasswordInput value={password} onChange={setPassword} />}
        </div>
        <p className="hint">{ACCESS_HELP[access]}</p>
      </div>
      <button className="btn btn-primary btn-lg" onClick={createRoom}>Abrir una sala</button>

      <div className="divider"><span>o entra con un código</span></div>

      <div className="row">
        <input aria-label="Código de sala" className="input code-input" placeholder="ABC123" maxLength={6}
               value={joinCode}
               onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
               onKeyDown={(e) => e.key === "Enter" && void entrance.enter(joinCode, false)} />
        <button className="btn" onClick={() => void entrance.enter(joinCode, false)}>Entrar</button>
        <button className="btn btn-ghost" onClick={() => void entrance.enter(joinCode, true)}>Mirar</button>
      </div>

      {entrance.error && !entrance.asking && <p className="error" role="alert"><Warning size={15} weight="fill" /> {entrance.error}</p>}

      {!me?.user && (
        <p className="hint">
          Puedes correr como invitado sin registrarte. Para guardar récords, tener amigos,
          salir en las clasificaciones y jugar rankeds hace falta cuenta.
        </p>
      )}
    </section>
  );
}

function PasswordPrompt({ entrance }: { entrance: Entrance }) {
  const [password, setPassword] = useState("");
  const { code, watch } = entrance.asking!;
  return (
    <form className="password-prompt" onSubmit={(e) => {
      e.preventDefault();
      if (password.trim()) void entrance.enter(code, watch, password.trim());
    }}>
      <p><Lock size={15} weight="fill" /> La sala <b>{code}</b> pide contraseña.</p>
      <div className="row">
        <PasswordInput value={password} onChange={setPassword} autoFocus />
        <button className="btn btn-primary" disabled={!password.trim()}>Entrar</button>
        <button type="button" className="btn btn-ghost" onClick={entrance.cancel}>Cancelar</button>
      </div>
      {entrance.error && <p className="error" role="alert"><Warning size={15} weight="fill" /> {entrance.error}</p>}
    </form>
  );
}

type Entrance = ReturnType<typeof useEntrance>;

/** Entrar o mirar, venga de la lista, de un amigo, del código o de un enlace. */
function useEntrance(displayName: string, onEnter: (entry: RoomEntry) => void) {
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ code: string; watch: boolean } | null>(null);
  const [back, setBack] = useState(lastRoom);
  const busy = useRef(false);

  function warn(message: string) {
    setError(message);
    document.getElementById("entrada")?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function nameOrWarn() {
    setError(null);
    if (!displayName) warn("Ponte un nombre antes de salir a la pista.");
    return displayName;
  }
  async function enter(rawCode: string, watch: boolean, password?: string, name = displayName) {
    if (busy.current) return;
    setError(null);
    if (!watch && !name && !nameOrWarn()) return;
    const code = rawCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) return warn("El código de sala son 6 caracteres.");
    busy.current = true;
    try {
      await post("/api/rooms/enter", { room: code, watch, password });
      onEnter({ roomCode: code, name, create: false, watch });
    } catch (err) {
      if (err instanceof ApiError && (err.reason === "not_found" || err.reason === "kicked") && lastRoom()?.code === code) {
        forgetRoom();
        setBack(null);
      }
      void mutate("/api/rooms"); // lo que decía la lista ya no era cierto
      if (err instanceof ApiError && err.reason === "password_required") setAsking({ code, watch });
      else {
        // Con la contraseña mal se vuelve a intentar ahí mismo; lo demás ya no se arregla con ella.
        if (!(err instanceof ApiError) || err.reason) setAsking((now) => (err as ApiError).reason === "wrong_password" ? now : null);
        warn((err as Error).message);
      }
    } finally {
      busy.current = false;
    }
  }
  return { back, forget: () => { forgetRoom(); setBack(null); }, error, asking, warn, nameOrWarn, enter, cancel: () => { setAsking(null); setError(null); } };
}
