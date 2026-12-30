import type { PowerView } from "../../shared/protocol";

/** Cómo le fue a ese lugar con el último lodo; null si no iba con él. */
export function mudOn(power: PowerView | null, slot: number): { from: number; blocked: boolean } | null {
  if (!power || power.kind === "shield") return null;
  const hit = power.kind === "storm" ? power.hits?.find((h) => h.slot === slot) : power.to === slot ? power : null;
  return hit ? { from: power.from, blocked: hit.blocked } : null;
}
