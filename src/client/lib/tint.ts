const KEY = "caballos:tint";

/** Si a esta persona le gusta su montura teñida: se recuerda para la próxima sala. */
export function prefersTint(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}

export function rememberTint(on: boolean) {
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* sin almacenamiento, solo dura esta sala */ }
}
