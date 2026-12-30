/**
 * El establo: monturas y sombreros que se ganan jugando. Son puro adorno; nada
 * de aquí cambia una carrera.
 */

export type StableStat = "races" | "wins" | "podiums" | "best_wpm";

export interface StableItem {
  id: string;
  kind: "mount" | "hat";
  name: string;
  /** Null: disponible desde el principio. */
  need: { stat: StableStat; value: number } | null;
}

export const DEFAULT_MOUNT = "caballo";
export const NO_HAT = "ninguno";

export const STABLE: readonly StableItem[] = [
  { id: DEFAULT_MOUNT, kind: "mount", name: "Caballo", need: null },
  { id: "tortuga", kind: "mount", name: "Tortuga", need: { stat: "races", value: 5 } },
  { id: "cebra", kind: "mount", name: "Cebra", need: { stat: "races", value: 25 } },
  { id: "camello", kind: "mount", name: "Camello", need: { stat: "podiums", value: 5 } },
  { id: "dodo", kind: "mount", name: "Dodo", need: { stat: "best_wpm", value: 50 } },
  { id: "dinosaurio", kind: "mount", name: "Dinosaurio", need: { stat: "wins", value: 10 } },
  { id: "unicornio", kind: "mount", name: "Unicornio", need: { stat: "best_wpm", value: 90 } },
  { id: "perro", kind: "mount", name: "Perro", need: null },
  { id: "gato", kind: "mount", name: "Gato", need: null },
  { id: "pollito", kind: "mount", name: "Pollito", need: null },
  { id: "raton", kind: "mount", name: "Ratón", need: { stat: "races", value: 2 } },
  { id: "conejo", kind: "mount", name: "Conejo", need: { stat: "races", value: 4 } },
  { id: "vaca", kind: "mount", name: "Vaca", need: { stat: "races", value: 6 } },
  { id: "cerdo", kind: "mount", name: "Cerdo", need: { stat: "races", value: 8 } },
  { id: "oveja", kind: "mount", name: "Oveja", need: { stat: "races", value: 10 } },
  { id: "gallina", kind: "mount", name: "Gallina", need: { stat: "races", value: 12 } },
  { id: "pato", kind: "mount", name: "Pato", need: { stat: "races", value: 14 } },
  { id: "pez", kind: "mount", name: "Pez", need: { stat: "races", value: 16 } },
  { id: "rana", kind: "mount", name: "Rana", need: { stat: "races", value: 18 } },
  { id: "hormiga", kind: "mount", name: "Hormiga", need: { stat: "races", value: 20 } },
  { id: "oruga", kind: "mount", name: "Oruga", need: { stat: "races", value: 22 } },
  { id: "gusano", kind: "mount", name: "Gusano", need: { stat: "races", value: 24 } },
  { id: "hamster", kind: "mount", name: "Hámster", need: { stat: "races", value: 28 } },
  { id: "burro", kind: "mount", name: "Burro", need: { stat: "races", value: 32 } },
  { id: "cabra", kind: "mount", name: "Cabra", need: { stat: "races", value: 36 } },
  { id: "rata", kind: "mount", name: "Rata", need: { stat: "races", value: 40 } },
  { id: "paloma", kind: "mount", name: "Paloma", need: { stat: "races", value: 45 } },
  { id: "ganso", kind: "mount", name: "Ganso", need: { stat: "races", value: 50 } },
  { id: "mosca", kind: "mount", name: "Mosca", need: { stat: "races", value: 55 } },
  { id: "arana", kind: "mount", name: "Araña", need: { stat: "races", value: 60 } },
  { id: "catarina", kind: "mount", name: "Catarina", need: { stat: "races", value: 65 } },
  { id: "cangrejo", kind: "mount", name: "Cangrejo", need: { stat: "races", value: 70 } },
  { id: "camaron", kind: "mount", name: "Camarón", need: { stat: "races", value: 75 } },
  { id: "castor", kind: "mount", name: "Castor", need: { stat: "races", value: 80 } },
  { id: "erizo", kind: "mount", name: "Erizo", need: { stat: "races", value: 90 } },
  { id: "buey", kind: "mount", name: "Buey", need: { stat: "races", value: 100 } },
  { id: "cucaracha", kind: "mount", name: "Cucaracha", need: { stat: "races", value: 110 } },
  { id: "hipopotamo", kind: "mount", name: "Hipopótamo", need: { stat: "races", value: 120 } },
  { id: "elefante", kind: "mount", name: "Elefante", need: { stat: "races", value: 140 } },
  { id: "bactriano", kind: "mount", name: "Camello de dos jorobas", need: { stat: "races", value: 160 } },
  { id: "ballena", kind: "mount", name: "Ballena", need: { stat: "races", value: 180 } },
  { id: "cachalote", kind: "mount", name: "Ballena con chorro", need: { stat: "races", value: 220 } },
  { id: "mamut", kind: "mount", name: "Mamut", need: { stat: "races", value: 300 } },
  { id: "pajaro", kind: "mount", name: "Pájaro", need: { stat: "podiums", value: 2 } },
  { id: "gato-negro", kind: "mount", name: "Gato negro", need: { stat: "podiums", value: 4 } },
  { id: "ardilla", kind: "mount", name: "Ardilla", need: { stat: "podiums", value: 6 } },
  { id: "mono", kind: "mount", name: "Mono", need: { stat: "podiums", value: 8 } },
  { id: "abeja", kind: "mount", name: "Abeja", need: { stat: "podiums", value: 11 } },
  { id: "cascaron", kind: "mount", name: "Pollito en cascarón", need: { stat: "podiums", value: 14 } },
  { id: "pinguino", kind: "mount", name: "Pingüino", need: { stat: "podiums", value: 17 } },
  { id: "koala", kind: "mount", name: "Koala", need: { stat: "podiums", value: 20 } },
  { id: "poodle", kind: "mount", name: "Caniche", need: { stat: "podiums", value: 23 } },
  { id: "mapache", kind: "mount", name: "Mapache", need: { stat: "podiums", value: 26 } },
  { id: "nutria", kind: "mount", name: "Nutria", need: { stat: "podiums", value: 30 } },
  { id: "foca", kind: "mount", name: "Foca", need: { stat: "podiums", value: 34 } },
  { id: "llama", kind: "mount", name: "Llama", need: { stat: "podiums", value: 38 } },
  { id: "pez-tropical", kind: "mount", name: "Pez tropical", need: { stat: "podiums", value: 42 } },
  { id: "pez-globo", kind: "mount", name: "Pez globo", need: { stat: "podiums", value: 46 } },
  { id: "perico", kind: "mount", name: "Perico", need: { stat: "podiums", value: 50 } },
  { id: "mariposa", kind: "mount", name: "Mariposa", need: { stat: "podiums", value: 55 } },
  { id: "panda", kind: "mount", name: "Panda", need: { stat: "podiums", value: 60 } },
  { id: "zorrillo", kind: "mount", name: "Zorrillo", need: { stat: "podiums", value: 65 } },
  { id: "tejon", kind: "mount", name: "Tejón", need: { stat: "podiums", value: 70 } },
  { id: "flamenco", kind: "mount", name: "Flamenco", need: { stat: "podiums", value: 80 } },
  { id: "jirafa", kind: "mount", name: "Jirafa", need: { stat: "podiums", value: 90 } },
  { id: "cisne", kind: "mount", name: "Cisne", need: { stat: "podiums", value: 100 } },
  { id: "medusa", kind: "mount", name: "Medusa", need: { stat: "podiums", value: 115 } },
  { id: "langosta", kind: "mount", name: "Langosta", need: { stat: "podiums", value: 130 } },
  { id: "pavorreal", kind: "mount", name: "Pavorreal", need: { stat: "podiums", value: 150 } },
  { id: "gallo", kind: "mount", name: "Gallo", need: { stat: "wins", value: 2 } },
  { id: "perro-rescate", kind: "mount", name: "Perro de asistencia", need: { stat: "wins", value: 4 } },
  { id: "carnero", kind: "mount", name: "Carnero", need: { stat: "wins", value: 6 } },
  { id: "pavo", kind: "mount", name: "Pavo", need: { stat: "wins", value: 8 } },
  { id: "jabali", kind: "mount", name: "Jabalí", need: { stat: "wins", value: 12 } },
  { id: "serpiente", kind: "mount", name: "Serpiente", need: { stat: "wins", value: 14 } },
  { id: "bufalo", kind: "mount", name: "Búfalo", need: { stat: "wins", value: 16 } },
  { id: "lobo", kind: "mount", name: "Lobo", need: { stat: "wins", value: 18 } },
  { id: "oso", kind: "mount", name: "Oso", need: { stat: "wins", value: 21 } },
  { id: "escorpion", kind: "mount", name: "Escorpión", need: { stat: "wins", value: 24 } },
  { id: "murcielago", kind: "mount", name: "Murciélago", need: { stat: "wins", value: 27 } },
  { id: "buho", kind: "mount", name: "Búho", need: { stat: "wins", value: 30 } },
  { id: "cuervo", kind: "mount", name: "Cuervo", need: { stat: "wins", value: 34 } },
  { id: "gorila", kind: "mount", name: "Gorila", need: { stat: "wins", value: 38 } },
  { id: "orangutan", kind: "mount", name: "Orangután", need: { stat: "wins", value: 42 } },
  { id: "rinoceronte", kind: "mount", name: "Rinoceronte", need: { stat: "wins", value: 46 } },
  { id: "bisonte", kind: "mount", name: "Bisonte", need: { stat: "wins", value: 50 } },
  { id: "alce", kind: "mount", name: "Alce", need: { stat: "wins", value: 55 } },
  { id: "cocodrilo", kind: "mount", name: "Cocodrilo", need: { stat: "wins", value: 60 } },
  { id: "oso-polar", kind: "mount", name: "Oso polar", need: { stat: "wins", value: 65 } },
  { id: "pulpo", kind: "mount", name: "Pulpo", need: { stat: "wins", value: 70 } },
  { id: "calamar", kind: "mount", name: "Calamar", need: { stat: "wins", value: 75 } },
  { id: "orca", kind: "mount", name: "Orca", need: { stat: "wins", value: 85 } },
  { id: "cuellilargo", kind: "mount", name: "Braquiosaurio", need: { stat: "wins", value: 100 } },
  { id: "leon", kind: "mount", name: "León", need: { stat: "wins", value: 120 } },
  { id: "dragon", kind: "mount", name: "Dragón", need: { stat: "wins", value: 150 } },
  { id: "caracol", kind: "mount", name: "Caracol", need: { stat: "best_wpm", value: 15 } },
  { id: "perezoso", kind: "mount", name: "Perezoso", need: { stat: "best_wpm", value: 20 } },
  { id: "escarabajo", kind: "mount", name: "Escarabajo", need: { stat: "best_wpm", value: 25 } },
  { id: "grillo", kind: "mount", name: "Grillo", need: { stat: "best_wpm", value: 30 } },
  { id: "lagartija", kind: "mount", name: "Lagartija", need: { stat: "best_wpm", value: 35 } },
  { id: "mosquito", kind: "mount", name: "Mosquito", need: { stat: "best_wpm", value: 40 } },
  { id: "canguro", kind: "mount", name: "Canguro", need: { stat: "best_wpm", value: 45 } },
  { id: "venado", kind: "mount", name: "Venado", need: { stat: "best_wpm", value: 55 } },
  { id: "zorro", kind: "mount", name: "Zorro", need: { stat: "best_wpm", value: 60 } },
  { id: "potro", kind: "mount", name: "Caballo sin jinete", need: { stat: "best_wpm", value: 65 } },
  { id: "delfin", kind: "mount", name: "Delfín", need: { stat: "best_wpm", value: 70 } },
  { id: "tigre", kind: "mount", name: "Tigre", need: { stat: "best_wpm", value: 75 } },
  { id: "leopardo", kind: "mount", name: "Leopardo", need: { stat: "best_wpm", value: 80 } },
  { id: "tiburon", kind: "mount", name: "Tiburón", need: { stat: "best_wpm", value: 100 } },
  { id: "aguila", kind: "mount", name: "Águila", need: { stat: "best_wpm", value: 110 } },
  { id: "fenix", kind: "mount", name: "Fénix", need: { stat: "best_wpm", value: 125 } },
  { id: NO_HAT, kind: "hat", name: "Sin sombrero", need: null },
  { id: "gorra", kind: "hat", name: "Gorra", need: { stat: "races", value: 3 } },
  { id: "paja", kind: "hat", name: "Sombrero de paja", need: { stat: "races", value: 15 } },
  { id: "copa", kind: "hat", name: "Sombrero de copa", need: { stat: "podiums", value: 10 } },
  { id: "birrete", kind: "hat", name: "Birrete", need: { stat: "best_wpm", value: 70 } },
  { id: "corona", kind: "hat", name: "Corona", need: { stat: "wins", value: 25 } },
  { id: "flor", kind: "hat", name: "Flor", need: { stat: "races", value: 8 } },
  { id: "liston", kind: "hat", name: "Moño", need: { stat: "races", value: 25 } },
  { id: "hongo", kind: "hat", name: "Hongo", need: { stat: "races", value: 50 } },
  { id: "nido", kind: "hat", name: "Nido", need: { stat: "races", value: 100 } },
  { id: "girasol", kind: "hat", name: "Girasol", need: { stat: "podiums", value: 5 } },
  { id: "pluma", kind: "hat", name: "Pluma", need: { stat: "podiums", value: 20 } },
  { id: "rosa", kind: "hat", name: "Rosa", need: { stat: "wins", value: 5 } },
  { id: "rescate", kind: "hat", name: "Casco de rescate", need: { stat: "wins", value: 10 } },
  { id: "militar", kind: "hat", name: "Casco militar", need: { stat: "wins", value: 15 } },
];

export type StableStats = Partial<Record<StableStat, number>>;

export function findItem(kind: StableItem["kind"], id: unknown): StableItem | undefined {
  return STABLE.find((item) => item.kind === kind && item.id === id);
}

/** Lo ganado primero, en su orden; después, lo que falta, de lo más cercano a lo más lejano. */
export function shelfOf(kind: StableItem["kind"], stats: StableStats): StableItem[] {
  const progress = ({ need }: StableItem) =>
    need === null ? 1 : Math.min(1, (stats[need.stat] ?? 0) / need.value);
  return STABLE.filter((item) => item.kind === kind)
    .sort((a, b) => progress(b) - progress(a) || (isUnlocked(a, stats) ? 0 : a.need!.value - b.need!.value));
}

export function isUnlocked(item: StableItem, stats: StableStats): boolean {
  return item.need === null || (stats[item.need.stat] ?? 0) >= item.need.value;
}
