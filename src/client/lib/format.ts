export const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

/** «2026-12-23» → «23 de diciembre». En UTC: es una fecha, no un instante. */
export const formatDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });
