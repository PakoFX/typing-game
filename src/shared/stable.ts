/**
 * El establo: monturas y sombreros que se ganan jugando. Son puro adorno; nada
 * de aquí cambia una carrera.
 */

export type StableStat = "races" | "wins" | "podiums" | "best_wpm";

export interface StableItem {
  id: string;
  kind: "mount" | "hat";
  emoji: string;
  name: string;
  /** Null: disponible desde el principio. */
  need: { stat: StableStat; value: number } | null;
}

export const DEFAULT_MOUNT = "caballo";
export const NO_HAT = "ninguno";

export const STABLE: readonly StableItem[] = [
  { id: DEFAULT_MOUNT, kind: "mount", emoji: "🏇", name: "Caballo", need: null },
  { id: "tortuga", kind: "mount", emoji: "🐢", name: "Tortuga", need: { stat: "races", value: 5 } },
  { id: "cebra", kind: "mount", emoji: "🦓", name: "Cebra", need: { stat: "races", value: 25 } },
  { id: "camello", kind: "mount", emoji: "🐪", name: "Camello", need: { stat: "podiums", value: 5 } },
  { id: "dodo", kind: "mount", emoji: "🦤", name: "Dodo", need: { stat: "best_wpm", value: 50 } },
  { id: "dinosaurio", kind: "mount", emoji: "🦖", name: "Dinosaurio", need: { stat: "wins", value: 10 } },
  { id: "unicornio", kind: "mount", emoji: "🦄", name: "Unicornio", need: { stat: "best_wpm", value: 90 } },
  { id: NO_HAT, kind: "hat", emoji: "", name: "Sin sombrero", need: null },
  { id: "gorra", kind: "hat", emoji: "🧢", name: "Gorra", need: { stat: "races", value: 3 } },
  { id: "paja", kind: "hat", emoji: "👒", name: "Sombrero de paja", need: { stat: "races", value: 15 } },
  { id: "copa", kind: "hat", emoji: "🎩", name: "Sombrero de copa", need: { stat: "podiums", value: 10 } },
  { id: "birrete", kind: "hat", emoji: "🎓", name: "Birrete", need: { stat: "best_wpm", value: 70 } },
  { id: "corona", kind: "hat", emoji: "👑", name: "Corona", need: { stat: "wins", value: 25 } },
];

export type StableStats = Partial<Record<StableStat, number>>;

export function findItem(kind: StableItem["kind"], id: unknown): StableItem | undefined {
  return STABLE.find((item) => item.kind === kind && item.id === id);
}

export function isUnlocked(item: StableItem, stats: StableStats): boolean {
  return item.need === null || (stats[item.need.stat] ?? 0) >= item.need.value;
}
