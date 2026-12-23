import { useState } from "react";
import type { Me } from "../lib/me";
import { post } from "../lib/api";
import { copyToClipboard, referralUrl, storedReferrer } from "../lib/links";
import { useForgetData } from "../state/useForgetData";
import { useSubmit } from "../state/useSubmit";
import { Field, FormError } from "./Field";
import { GoogleButton } from "./GoogleButton";
import { Silks } from "./Silks";

type Mode = "login" | "register" | "recover";

export function Account({ me }: { me?: Me }) {
  const refresh = useForgetData();
  const [mode, setMode] = useState<Mode | null>(null);
  return (
    <section className="panel">
      {me?.user ? <SignedIn username={me.user.username} refresh={refresh} /> :
        mode === "recover" ? <Recover onBack={() => setMode("login")} /> :
        mode ? <Credentials key={mode} me={me} mode={mode} setMode={setMode} refresh={refresh} /> : (
          <div className="auth-in">
            <span className="muted">Sin cuenta tus tiempos no se guardan.</span>
            <button className="btn btn-sm" onClick={() => setMode("login")}>Entrar o registrarse</button>
          </div>
        )}
    </section>
  );
}

function SignedIn({ username, refresh }: { username: string; refresh: () => Promise<unknown> }) {
  const [copied, setCopied] = useState(false);
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/logout");
    await refresh();
  });
  const url = referralUrl(username);
  return (
    <>
      <div className="auth-in">
        <span className="row-label">
          <Silks slot={0} color="#ffb43c" size={20} />
          Corres como <strong>{username}</strong>
        </span>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => submit()}>Cerrar sesión</button>
      </div>

      {/* Referidos: un enlace por persona, no un programa de puntos. */}
      <div className="invite">
        <input className="input" aria-label="Enlace de invitación" readOnly value={url}
               onFocus={(e) => e.currentTarget.select()} />
        <button className="btn btn-sm" onClick={async () => {
          setCopied(await copyToClipboard(url));
          setTimeout(() => setCopied(false), 1600);
        }}>{copied ? "Copiado" : "Copiar"}</button>
      </div>
      <p className="hint">Quien se registre con tu enlace queda apuntado como invitado tuyo.</p>
      <FormError>{error}</FormError>
    </>
  );
}

function Credentials({ me, mode, setMode, refresh }: {
  me?: Me; mode: "login" | "register"; setMode: (mode: Mode | null) => void; refresh: () => Promise<unknown>;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const isNew = mode === "register";
  const { busy, error, submit } = useSubmit(async () => {
    await post(`/api/auth/${mode}`, { username, password, ...(isNew ? { email, ref: storedReferrer() } : {}) });
    await refresh();
  });

  return (
    <>
      <div className="card-title"><h2>{isNew ? "Crear cuenta" : "Entrar"}</h2></div>
      {me?.methods?.google && (
        <>
          <GoogleButton label="Continuar con Google" />
          <div className="divider"><span>o con usuario y contraseña</span></div>
        </>
      )}
      <form onSubmit={submit}>
        <Field label="Usuario" autoComplete="username" maxLength={15} required value={username} onChange={setUsername} />
        <Field label="Contraseña" type="password" autoComplete={isNew ? "new-password" : "current-password"}
               maxLength={200} required value={password} onChange={setPassword} />
        {isNew && me?.methods?.email && (
          <>
            <Field label="Correo (opcional)" type="email" autoComplete="email" maxLength={254}
                   value={email} onChange={setEmail} />
            <p className="hint">Solo sirve para recuperar la cuenta. Sin correo, una contraseña perdida no se puede recuperar.</p>
          </>
        )}
        <div className="row">
          <button className="btn btn-primary" disabled={busy}>{isNew ? "Crear cuenta" : "Entrar"}</button>
          <button type="button" className="btn" onClick={() => setMode(isNew ? "login" : "register")}>
            {isNew ? "Ya tengo cuenta" : "Crear cuenta"}
          </button>
          {!isNew && me?.methods?.email && (
            <button type="button" className="btn btn-ghost" onClick={() => setMode("recover")}>Olvidé mi contraseña</button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => setMode(null)}>Ahora no</button>
        </div>
      </form>
      <FormError>{error}</FormError>
      {isNew && (
        <p className="hint">Al crear la cuenta aceptas el <a href="/privacidad.html">aviso de privacidad</a>.</p>
      )}
      {storedReferrer() && <p className="hint">Te invitó <strong>{storedReferrer()}</strong>.</p>}
    </>
  );
}

function Recover({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/recover", { email });
    setSent(true);
  });
  return (
    <>
      <div className="card-title"><h2>Recuperar cuenta</h2></div>
      {sent ? (
        <p role="status">
          Si ese correo está ligado a una cuenta, te llegará un enlace que vence en 30 minutos. Revisa también el correo no deseado; si no llega, intenta mañana.
        </p>
      ) : (
        <form onSubmit={submit}>
          <Field label="Correo de tu cuenta" type="email" autoComplete="email" maxLength={254} required
                 value={email} onChange={setEmail} />
          <button className="btn btn-primary" disabled={busy}>Mandar enlace</button>
        </form>
      )}
      <FormError>{error}</FormError>
      <div className="row"><button className="btn btn-ghost" onClick={onBack}>Volver</button></div>
    </>
  );
}
