import type { RoomAccess } from "../../shared/protocol";

export const ACCESS_NAMES: Record<RoomAccess, string> = {
  public: "Pública", password: "Con contraseña", friends: "Solo amigos", code: "Solo con código",
};

export const ACCESS_HELP: Record<RoomAccess, string> = {
  public: "Sale en la lista y entra cualquiera.",
  password: "Sale en la lista, pero hay que saber la contraseña.",
  friends: "Solo la ven y entran los amigos de quien manda en la sala.",
  code: "No sale en la lista: entra quien tenga el código o el enlace.",
};

const KEY = "caballos:access";

/** Lo que se eligió la última vez al abrir una sala. */
export function lastAccess(): RoomAccess {
  try {
    const saved = localStorage.getItem(KEY);
    return saved !== null && Object.hasOwn(ACCESS_NAMES, saved) ? saved as RoomAccess : "public";
  } catch { return "public"; }
}

export function rememberAccess(access: RoomAccess) {
  try { localStorage.setItem(KEY, access); } catch { /* sin almacenamiento, se elige cada vez */ }
}
