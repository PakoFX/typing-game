import { useState } from "react";
import { Field, FormError } from "../components/Field";
import type { AccountLink } from "../lib/account-link";
import { post } from "../lib/api";
import { storedReferrer } from "../lib/links";
import { useSubmit } from "../state/useSubmit";

const NOTICES: Record<string, string> = {
  conectada: "Google quedó conectado. Ya puedes entrar con esa cuenta.",
  cancelado: "Cancelaste la entrada con Google. No cambió nada.",
  suspendida: "Esta cuenta está suspendida.",
  "correo-en-uso": "Ya hay una cuenta con ese correo. Entra con tu usuario y conecta Google desde «Mi ficha». Si olvidaste la contraseña, recupérala con el correo.",
  "google-en-uso": "Esa cuenta de Google ya está conectada a otro usuario.",
};

/** A donde se llega desde un enlace del correo o al volver de Google. */
export function AccountReturn({ link, onDone }: { link: AccountLink; onDone: () => void }) {
  return (
    <section className="panel">
      {link.kind === "google" ? <GoogleResult outcome={link.outcome} onDone={onDone} /> :
        link.kind === "confirm" ? <Confirm token={link.token} /> :
        <Reset token={link.token} onDone={onDone} />}
      <div className="row"><button className="btn btn-ghost" onClick={onDone}>Ir al inicio</button></div>
    </section>
  );
}

function GoogleResult({ outcome, onDone }: { outcome: string; onDone: () => void }) {
  if (outcome === "apodo") return <Nickname onDone={onDone} />;
  return (
    <>
      <div className="card-title"><h2>Tu cuenta</h2></div>
      <p role="status">{NOTICES[outcome] ?? "No se pudo entrar con Google. Intenta de nuevo."}</p>
    </>
  );
}

/** Pide un clic: hay filtros de correo que abren los enlaces solos. */
function Confirm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/email/confirm", { token });
    setDone(true);
  });
  return (
    <>
      <div className="card-title"><h2>Confirmar correo</h2></div>
      {done ? <p role="status">Correo confirmado. Ya puedes recuperar tu cuenta con él.</p> : (
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => submit()}>Confirmar mi correo</button>
      )}
      <FormError>{error}</FormError>
    </>
  );
}

function Reset({ token, onDone }: { token: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/reset", { token, password });
    onDone();
  });
  return (
    <form onSubmit={submit}>
      <div className="card-title"><h2>Contraseña nueva</h2></div>
      <Field label="Contraseña nueva" type="password" autoComplete="new-password" maxLength={200} required
             value={password} onChange={setPassword} />
      <p className="hint">Mínimo 10 caracteres. Se cerrará la sesión en los demás dispositivos.</p>
      <button className="btn btn-primary btn-lg" disabled={busy}>Guardar y entrar</button>
      <FormError>{error}</FormError>
    </form>
  );
}

function Nickname({ onDone }: { onDone: () => void }) {
  const [username, setUsername] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/google/signup", { username, ref: storedReferrer() });
    onDone();
  });
  return (
    <form onSubmit={submit}>
      <div className="card-title"><h2>Elige tu apodo</h2></div>
      <p>Es lo único que verán los demás. Tu nombre y tu correo de Google no se muestran.</p>
      <Field label="Usuario" autoComplete="off" maxLength={15} required value={username} onChange={setUsername} />
      <button className="btn btn-primary btn-lg" disabled={busy}>Crear cuenta</button>
      <p className="hint">Al crear la cuenta aceptas el <a href="/privacidad.html">aviso de privacidad</a>.</p>
      <FormError>{error}</FormError>
    </form>
  );
}
