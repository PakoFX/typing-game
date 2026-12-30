export const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

/** Cuenta regresiva: «0:32». Redondea hacia arriba para no marcar 0:00 antes de tiempo. */
export function countdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** «2026-12-23» → «23 de diciembre». En UTC: es una fecha, no un instante. */
export const formatDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });
