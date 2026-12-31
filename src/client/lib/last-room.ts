/** La sala de la que se salió hace poco, para poder volver aunque se haya recargado la página. */
const KEY = "caballos:last-room";
const MAX_AGE_MS = 30 * 60_000;

export interface LastRoom { code: string; name: string }

export function rememberRoom(room: LastRoom) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...room, at: Date.now() })); } catch { /* sin almacenamiento */ }
}
export function forgetRoom() {
  try { localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
}
export function lastRoom(now = Date.now()): LastRoom | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return saved && /^[A-Z0-9]{6}$/.test(saved.code) && now - saved.at < MAX_AGE_MS
      ? { code: saved.code, name: String(saved.name ?? "") } : null;
  } catch { return null; }
}
