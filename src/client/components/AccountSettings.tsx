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

/** Correo, Google y baja. Solo lo ve quien es dueño de la ficha. */
export function AccountSettings({ onDeleted }: { onDeleted: () => void }) {
  const { data: me } = useSWR<Me>("/api/auth/me", fetcher<Me>);
  const { data, error, mutate } = useSWR<AccountData>("/api/auth/account", fetcher<AccountData>);
  const [open, setOpen] = useState<"email" | "google" | "delete" | null>(null);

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
              <button className="btn" aria-expanded={open === "email"} onClick={() => setOpen(open === "email" ? null : "email")}>
                {data.email ? "Cambiar correo" : "Agregar correo"}
              </button>
            )}
            {me?.methods?.google && !data.google && (
              <button className="btn" aria-expanded={open === "google"}
                onClick={() => setOpen(open === "google" ? null : "google")}>Conectar Google</button>
            )}
            <button className="btn btn-ghost" aria-expanded={open === "delete"}
              onClick={() => setOpen(open === "delete" ? null : "delete")}>Borrar cuenta</button>
          </div>
          {open === "email" && <EmailForm hasPassword={data.hasPassword} />}
          {open === "google" && <GoogleForm />}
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
  if (sent) return <p role="status">Te mandamos un enlace a <strong className="wrap">{email}</strong>. Ábrelo para confirmar el correo.</p>;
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
