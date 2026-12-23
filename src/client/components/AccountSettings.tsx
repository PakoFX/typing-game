import { useState } from "react";
import useSWR from "swr";
import { goToGoogle } from "../lib/account-link";
import { fetcher, post } from "../lib/api";
import type { Me } from "../lib/me";
import { useForgetData } from "../state/useForgetData";
import { useSubmit } from "../state/useSubmit";
import { Field, FormError } from "./Field";
import { Retry } from "./Retry";

interface AccountData {
  email: string | null;
  google: boolean;
  hasPassword: boolean;
}

/** Correo, contraseña, Google y baja. Solo lo ve quien es dueño de la ficha. */
export function AccountSettings({ onDeleted }: { onDeleted: () => void }) {
  const { data: me } = useSWR<Me>("/api/auth/me", fetcher<Me>);
  const { data, error, mutate } = useSWR<AccountData>("/api/auth/account", fetcher<AccountData>);
  const [open, setOpen] = useState<"email" | "password" | "google" | "unlink" | "delete" | null>(null);
  const [notice, setNotice] = useState("");
  const toggle = (form: NonNullable<typeof open>) => {
    setNotice("");
    setOpen(open === form ? null : form);
  };
  const done = (form: typeof open) => (text: string) => {
    // Pudo abrirse otro formulario mientras contestaba el servidor.
    setOpen((now) => (now === form ? null : now));
    setNotice(text);
    void mutate();
  };

  return (
    <section className="panel">
      <div className="panel-head"><h3>Tu cuenta</h3></div>
      {error ? <Retry error={error} retry={() => void mutate()} /> : !data ? <p role="status">Cargando…</p> : (
        <>
          <p>{data.email
            ? <>Correo de recuperación: <strong className="wrap">{data.email}</strong></>
            : "Sin correo. Si pierdes la contraseña, no podrás recuperar la cuenta."}</p>
          <p>{data.google ? "Google está conectado." : "Google no está conectado."}</p>
          <div className="row">
            {me?.methods?.email && (
              <button className="btn" aria-expanded={open === "email"} onClick={() => toggle("email")}>
                {data.email ? "Cambiar correo" : "Agregar correo"}
              </button>
            )}
            <button className="btn" aria-expanded={open === "password"} onClick={() => toggle("password")}>
              {data.hasPassword ? "Cambiar contraseña" : "Crear contraseña"}
            </button>
            {me?.methods?.google && !data.google && (
              <button className="btn" aria-expanded={open === "google"} onClick={() => toggle("google")}>Conectar Google</button>
            )}
            {data.google && (
              <button className="btn" aria-expanded={open === "unlink"} onClick={() => toggle("unlink")}>Desconectar Google</button>
            )}
            <button className="btn btn-ghost" aria-expanded={open === "delete"}
              onClick={() => toggle("delete")}>Borrar cuenta</button>
          </div>
          {open === "email" && <EmailForm hasPassword={data.hasPassword} />}
          {open === "password" && <PasswordForm hasPassword={data.hasPassword} onDone={done("password")} />}
          {open === "google" && <GoogleForm />}
          {open === "unlink" && (data.hasPassword
            ? <UnlinkForm onDone={done("unlink")} />
            : <p>Primero crea una contraseña. Sin ella ya no podrías entrar a tu cuenta.</p>)}
          <p role="status">{notice}</p>
          {open === "delete" && me?.user && (
            <DeleteForm username={me.user.username} hasPassword={data.hasPassword} onDeleted={onDeleted} />
          )}
        </>
      )}
    </section>
  );
}

function EmailForm({ hasPassword }: { hasPassword: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/email", { email, password });
    setSent(true);
  });
  if (sent) return <p role="status">Te mandamos un mensaje a <strong className="wrap">{email}</strong>. Ábrelo para terminar.</p>;
  return (
    <form onSubmit={submit}>
      <Field label="Correo" type="email" autoComplete="email" maxLength={254} required value={email} onChange={setEmail} />
      {hasPassword && (
        <Field label="Contraseña actual" type="password" autoComplete="current-password" maxLength={200} required
               value={password} onChange={setPassword} />
      )}
      <button className="btn btn-primary" disabled={busy}>Mandar confirmación</button>
      <FormError>{error}</FormError>
    </form>
  );
}

function PasswordForm({ hasPassword, onDone }: { hasPassword: boolean; onDone: (notice: string) => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/password", { current, next });
    onDone("Contraseña guardada. Se cerró la sesión en los demás dispositivos.");
  });
  return (
    <form onSubmit={submit}>
      {hasPassword && (
        <Field label="Contraseña actual" type="password" autoComplete="current-password" maxLength={200} required
               value={current} onChange={setCurrent} />
      )}
      <Field label="Contraseña nueva" type="password" autoComplete="new-password" maxLength={200} required
             value={next} onChange={setNext} />
      <p className="hint">Mínimo 10 caracteres. Se cerrará la sesión en los demás dispositivos.</p>
      <button className="btn btn-primary" disabled={busy}>Guardar contraseña</button>
      <FormError>{error}</FormError>
    </form>
  );
}

function UnlinkForm({ onDone }: { onDone: (notice: string) => void }) {
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/google/unlink", { password });
    onDone("Google quedó desconectado. Desde ahora entras con tu usuario y contraseña.");
  });
  return (
    <form onSubmit={submit}>
      <p>Tu correo de recuperación no cambia. Se cerrará la sesión en los demás dispositivos.</p>
      <Field label="Contraseña actual" type="password" autoComplete="current-password" maxLength={200} required
             value={password} onChange={setPassword} />
      <button className="btn btn-primary" disabled={busy}>Quitar Google de mi cuenta</button>
      <FormError>{error}</FormError>
    </form>
  );
}

/** Solo la ve quien tiene contraseña: sin ella, la cuenta ya nació con Google. */
function GoogleForm() {
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(() => goToGoogle(true, password));
  return (
    <form onSubmit={submit}>
      <Field label="Contraseña actual" type="password" autoComplete="current-password" maxLength={200} required
             value={password} onChange={setPassword} />
      <button className="btn btn-primary" disabled={busy}>Continuar a Google</button>
      <FormError>{error}</FormError>
    </form>
  );
}

function DeleteForm({ username, hasPassword, onDeleted }: {
  username: string; hasPassword: boolean; onDeleted: () => void;
}) {
  const forget = useForgetData();
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await post("/api/auth/delete", { username: typed, password });
    await forget();
    onDeleted();
  });
  return (
    <form onSubmit={submit}>
      <p>Se borran tu usuario, correo, récords, fantasmas y rating. No se puede deshacer.</p>
      <Field label={`Escribe ${username} para confirmar`} autoComplete="off" required value={typed} onChange={setTyped} />
      {hasPassword && (
        <Field label="Contraseña actual" type="password" autoComplete="current-password" maxLength={200} required
               value={password} onChange={setPassword} />
      )}
      <button className="btn" disabled={busy}>Borrar mi cuenta</button>
      <FormError>{error}</FormError>
    </form>
  );
}
