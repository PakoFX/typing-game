import { post } from "./api";

/** Con qué volvió la persona: un enlace del correo o el resultado de entrar con Google. */
export type AccountLink =
  | { kind: "confirm"; token: string }
  | { kind: "reset"; token: string }
  | { kind: "google"; outcome: string };

const BACK_KEY = "caballos:volver";

/**
 * Lee el enlace y lo quita de la barra de direcciones: el token no debe quedar
 * en el historial. Va en el fragmento para que tampoco llegue a ningún registro.
 */
export function takeAccountLink(): AccountLink | null {
  const [, name, token] = /^#(confirmar|restablecer)=([\w-]{43})$/.exec(location.hash) ?? [];
  if (name && token) {
    history.replaceState(null, "", location.pathname);
    return { kind: name === "confirmar" ? "confirm" : "reset", token };
  }

  const outcome = new URLSearchParams(location.search).get("cuenta");
  if (!outcome) return null;
  // Se recupera la invitación con la que llegó antes de irse a Google.
  let back = "";
  try {
    back = sessionStorage.getItem(BACK_KEY) ?? "";
    sessionStorage.removeItem(BACK_KEY);
  } catch { /* modo privado */ }
  history.replaceState(null, "", location.pathname + back);
  return outcome === "ok" ? null : { kind: "google", outcome };
}

export async function goToGoogle(link = false, password?: string) {
  const { url } = await post<{ url: string }>("/api/auth/google", { link, password });
  try { sessionStorage.setItem(BACK_KEY, location.search); } catch { /* modo privado */ }
  location.assign(url);
}
