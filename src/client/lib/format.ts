export const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

/** Cuenta regresiva: «0:32». Redondea hacia arriba para no marcar 0:00 antes de tiempo. */
export function countdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** «2026-12-23» → «23 de diciembre». En UTC: es una fecha, no un instante. */
export const formatDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });

export const CATEGORY_NAMES: Record<string, string> = {
  historia: "Historia y Cultura", ciencia: "Ciencia y Naturaleza",
  tecnologia: "Tecnología y Computación", geografia: "Geografía y Universo",
};
export const DIFFICULTY_NAMES = { facil: "Fácil", normal: "Normal", dificil: "Difícil" };
export const MODE_NAMES = { normal: "Normal", sudden_death: "Muerte súbita", vidas: "Por vidas" };
