import { useState } from "react";
import { MAX_ROOM_PASSWORD, ROOM_ACCESS, type RoomAccess } from "../../shared/protocol";
import { ACCESS_HELP, ACCESS_NAMES, rememberAccess } from "../lib/access";
import type { RoomModel } from "../state/useRoomConnection";
import { Lock } from "./icons";

export function AccessSelect({ value, hasAccount, disabled, onChange }: {
  value: RoomAccess; hasAccount: boolean; disabled?: boolean; onChange: (access: RoomAccess) => void;
}) {
  return (
    <select value={value} disabled={disabled} aria-label="Quién puede entrar"
      onChange={(e) => onChange(e.target.value as RoomAccess)}>
      {ROOM_ACCESS.map((id) => (
        <option key={id} value={id} disabled={id === "friends" && !hasAccount}>
          {ACCESS_NAMES[id]}{id === "friends" && !hasAccount ? " (necesita cuenta)" : ""}
        </option>
      ))}
    </select>
  );
}

export function PasswordInput({ value, onChange, autoFocus }: {
  value: string; onChange: (value: string) => void; autoFocus?: boolean;
}) {
  return (
    <input className="input" type="text" aria-label="Contraseña de la sala" placeholder="Contraseña de la sala"
      autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={MAX_ROOM_PASSWORD} autoFocus={autoFocus}
      value={value} onChange={(e) => onChange(e.target.value)} />
  );
}

/** Dentro de la sala: quien manda puede cambiar quién entra. */
export function RoomAccessPanel({ room, isOwner, hasAccount }: { room: RoomModel; isOwner: boolean; hasAccount: boolean }) {
  // «Con contraseña» no se aplica hasta escribirla.
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const shown = editing ? "password" : room.access;

  function choose(access: RoomAccess) {
    setEditing(access === "password");
    if (access === "password") return;
    rememberAccess(access);
    room.send({ t: "access", access });
  }
  function save() {
    if (!password.trim()) return;
    rememberAccess("password");
    room.send({ t: "access", access: "password", password: password.trim() });
    setEditing(false);
    setPassword("");
  }

  return (
    <section className="panel">
      <div className="panel-head"><h3><Lock size={16} weight="fill" /> Quién puede entrar</h3></div>
      {!isOwner ? <p className="muted access-help">{ACCESS_NAMES[room.access]}. {ACCESS_HELP[room.access]}</p> : (
        <>
          <div className="row access-row">
            <AccessSelect value={shown} hasAccount={hasAccount} onChange={choose} />
            {room.access === "password" && !editing && (
              <button className="btn btn-ghost" onClick={() => setEditing(true)}>Cambiar contraseña</button>
            )}
          </div>
          {editing && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); save(); }}>
              <PasswordInput value={password} onChange={setPassword} autoFocus />
              <button className="btn" disabled={!password.trim()}>Poner contraseña</button>
            </form>
          )}
          <p className="hint">{ACCESS_HELP[shown]}{editing && room.access !== "password" && " Se aplica cuando la pongas."}</p>
        </>
      )}
    </section>
  );
}
