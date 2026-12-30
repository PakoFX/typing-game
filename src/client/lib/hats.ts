import type { CSSProperties } from "react";

/**
 * Dónde va el sombrero en cada montura. Las medidas son fracciones del dibujo,
 * ya mirando a la derecha. Por eso las monturas son imágenes propias y no emojis
 * de texto: cada sistema los dibuja distinto y la cabeza cambiaría de lugar.
 */
interface Head {
  /** Punto donde se apoya el sombrero. */
  x: number;
  y: number;
  /** Ancho de la cabeza a esa altura. */
  width: number;
  /** Inclinación, en grados. */
  tilt: number;
}

const HEADS: Record<string, Head> = {
  caballo: { x: 0.65, y: 0.13, width: 0.24, tilt: 0 },
  tortuga: { x: 0.77, y: 0.43, width: 0.31, tilt: 6 },
  cebra: { x: 0.74, y: 0.13, width: 0.23, tilt: 14 },
  camello: { x: 0.7, y: 0.11, width: 0.23, tilt: 4 },
  dodo: { x: 0.66, y: 0.07, width: 0.24, tilt: 4 },
  dinosaurio: { x: 0.75, y: 0.19, width: 0.24, tilt: 2 },
  unicornio: { x: 0.54, y: 0.22, width: 0.29, tilt: -8 },
  perro: { x: 0.63, y: 0.07, width: 0.28, tilt: 0 },
  gato: { x: 0.6, y: 0.17, width: 0.22, tilt: 4 },
  pollito: { x: 0.5, y: 0.08, width: 0.36, tilt: 0 },
  raton: { x: 0.62, y: 0.27, width: 0.26, tilt: 8 },
  conejo: { x: 0.55, y: 0.34, width: 0.24, tilt: 4 },
  vaca: { x: 0.71, y: 0.2, width: 0.2, tilt: 8 },
  cerdo: { x: 0.72, y: 0.19, width: 0.28, tilt: 6 },
  oveja: { x: 0.66, y: 0.07, width: 0.3, tilt: 0 },
  gallina: { x: 0.57, y: 0.12, width: 0.32, tilt: 6 },
  pato: { x: 0.61, y: 0.06, width: 0.26, tilt: 0 },
  pez: { x: 0.7, y: 0.36, width: 0.24, tilt: 14 },
  rana: { x: 0.5, y: 0.25, width: 0.3, tilt: 0 },
  hormiga: { x: 0.8, y: 0.31, width: 0.22, tilt: 6 },
  oruga: { x: 0.75, y: 0.1, width: 0.24, tilt: 4 },
  gusano: { x: 0.87, y: 0.44, width: 0.16, tilt: 6 },
  hamster: { x: 0.5, y: 0.25, width: 0.4, tilt: 0 },
  burro: { x: 0.74, y: 0.5, width: 0.2, tilt: 32 },
  cabra: { x: 0.63, y: 0.22, width: 0.2, tilt: 4 },
  rata: { x: 0.66, y: 0.24, width: 0.28, tilt: 8 },
  paloma: { x: 0.72, y: 0.42, width: 0.2, tilt: 0 },
  ganso: { x: 0.67, y: 0.06, width: 0.18, tilt: 4 },
  mosca: { x: 0.66, y: 0.46, width: 0.26, tilt: 4 },
  arana: { x: 0.47, y: 0.12, width: 0.28, tilt: 0 },
  catarina: { x: 0.63, y: 0.2, width: 0.2, tilt: 18 },
  cangrejo: { x: 0.5, y: 0.36, width: 0.22, tilt: 0 },
  camaron: { x: 0.68, y: 0.36, width: 0.2, tilt: -4 },
  castor: { x: 0.77, y: 0.06, width: 0.24, tilt: 4 },
  erizo: { x: 0.76, y: 0.4, width: 0.24, tilt: 16 },
  buey: { x: 0.76, y: 0.19, width: 0.2, tilt: 6 },
  cucaracha: { x: 0.66, y: 0.29, width: 0.13, tilt: 24 },
  hipopotamo: { x: 0.76, y: 0.36, width: 0.24, tilt: 14 },
  elefante: { x: 0.68, y: 0.12, width: 0.26, tilt: 0 },
  bactriano: { x: 0.72, y: 0.07, width: 0.2, tilt: 4 },
  ballena: { x: 0.68, y: 0.43, width: 0.26, tilt: -12 },
  cachalote: { x: 0.72, y: 0.42, width: 0.26, tilt: -10 },
  mamut: { x: 0.69, y: 0.09, width: 0.26, tilt: 6 },
  pajaro: { x: 0.73, y: 0.18, width: 0.24, tilt: 4 },
  "gato-negro": { x: 0.62, y: 0.16, width: 0.22, tilt: 4 },
  ardilla: { x: 0.73, y: 0.2, width: 0.18, tilt: 6 },
  mono: { x: 0.63, y: 0.13, width: 0.28, tilt: 0 },
  abeja: { x: 0.73, y: 0.28, width: 0.26, tilt: 4 },
  cascaron: { x: 0.47, y: 0.09, width: 0.34, tilt: 0 },
  pinguino: { x: 0.53, y: 0.07, width: 0.26, tilt: 0 },
  koala: { x: 0.5, y: 0.11, width: 0.4, tilt: 0 },
  poodle: { x: 0.61, y: 0.05, width: 0.24, tilt: 0 },
  mapache: { x: 0.83, y: 0.46, width: 0.18, tilt: 10 },
  nutria: { x: 0.8, y: 0.24, width: 0.24, tilt: 10 },
  foca: { x: 0.69, y: 0.11, width: 0.26, tilt: 2 },
  llama: { x: 0.81, y: 0.15, width: 0.15, tilt: 6 },
  "pez-tropical": { x: 0.7, y: 0.22, width: 0.24, tilt: 30 },
  "pez-globo": { x: 0.62, y: 0.2, width: 0.26, tilt: 6 },
  perico: { x: 0.7, y: 0.05, width: 0.26, tilt: 4 },
  mariposa: { x: 0.49, y: 0.32, width: 0.13, tilt: 4 },
  panda: { x: 0.5, y: 0.11, width: 0.4, tilt: 0 },
  zorrillo: { x: 0.77, y: 0.6, width: 0.18, tilt: 14 },
  tejon: { x: 0.76, y: 0.47, width: 0.2, tilt: 14 },
  flamenco: { x: 0.62, y: 0.06, width: 0.16, tilt: 4 },
  jirafa: { x: 0.68, y: 0.13, width: 0.14, tilt: 8 },
  cisne: { x: 0.74, y: 0.11, width: 0.2, tilt: 6 },
  medusa: { x: 0.57, y: 0.06, width: 0.36, tilt: 0 },
  langosta: { x: 0.5, y: 0.37, width: 0.14, tilt: 0 },
  pavorreal: { x: 0.52, y: 0.31, width: 0.11, tilt: 0 },
  gallo: { x: 0.65, y: 0.19, width: 0.2, tilt: 4 },
  "perro-rescate": { x: 0.83, y: 0.21, width: 0.16, tilt: 14 },
  carnero: { x: 0.68, y: 0.12, width: 0.28, tilt: 2 },
  pavo: { x: 0.75, y: 0.07, width: 0.15, tilt: 6 },
  jabali: { x: 0.6, y: 0.22, width: 0.26, tilt: 14 },
  serpiente: { x: 0.62, y: 0.07, width: 0.28, tilt: 4 },
  bufalo: { x: 0.72, y: 0.2, width: 0.24, tilt: 0 },
  lobo: { x: 0.49, y: 0.12, width: 0.34, tilt: 0 },
  oso: { x: 0.5, y: 0.08, width: 0.4, tilt: 0 },
  escorpion: { x: 0.5, y: 0.53, width: 0.16, tilt: 0 },
  murcielago: { x: 0.5, y: 0.36, width: 0.13, tilt: 0 },
  buho: { x: 0.5, y: 0.13, width: 0.3, tilt: 0 },
  cuervo: { x: 0.73, y: 0.18, width: 0.24, tilt: 4 },
  gorila: { x: 0.67, y: 0.06, width: 0.26, tilt: 4 },
  orangutan: { x: 0.45, y: 0.1, width: 0.22, tilt: 0 },
  rinoceronte: { x: 0.7, y: 0.29, width: 0.22, tilt: 20 },
  bisonte: { x: 0.76, y: 0.14, width: 0.28, tilt: 6 },
  alce: { x: 0.5, y: 0.28, width: 0.22, tilt: 0 },
  cocodrilo: { x: 0.55, y: 0.68, width: 0.2, tilt: 20 },
  "oso-polar": { x: 0.5, y: 0.11, width: 0.38, tilt: 0 },
  pulpo: { x: 0.36, y: 0.21, width: 0.34, tilt: 0 },
  calamar: { x: 0.3, y: 0.15, width: 0.3, tilt: -38 },
  orca: { x: 0.74, y: 0.13, width: 0.24, tilt: 22 },
  cuellilargo: { x: 0.76, y: 0.06, width: 0.2, tilt: 6 },
  leon: { x: 0.5, y: 0.08, width: 0.36, tilt: 0 },
  dragon: { x: 0.66, y: 0.13, width: 0.24, tilt: 6 },
  caracol: { x: 0.735, y: 0.06, width: 0.2, tilt: 0 },
  perezoso: { x: 0.75, y: 0.27, width: 0.26, tilt: 4 },
  escarabajo: { x: 0.75, y: 0.17, width: 0.14, tilt: 28 },
  grillo: { x: 0.78, y: 0.45, width: 0.2, tilt: 4 },
  lagartija: { x: 0.75, y: 0.07, width: 0.18, tilt: 20 },
  mosquito: { x: 0.66, y: 0.53, width: 0.12, tilt: 6 },
  canguro: { x: 0.83, y: 0.25, width: 0.16, tilt: 14 },
  venado: { x: 0.65, y: 0.25, width: 0.15, tilt: 4 },
  zorro: { x: 0.49, y: 0.27, width: 0.3, tilt: 0 },
  potro: { x: 0.8, y: 0.12, width: 0.16, tilt: 14 },
  delfin: { x: 0.7, y: 0.1, width: 0.26, tilt: 20 },
  tigre: { x: 0.8, y: 0.27, width: 0.24, tilt: 4 },
  leopardo: { x: 0.79, y: 0.26, width: 0.2, tilt: 8 },
  tiburon: { x: 0.7, y: 0.17, width: 0.24, tilt: 10 },
  aguila: { x: 0.75, y: 0.41, width: 0.17, tilt: 14 },
  fenix: { x: 0.49, y: 0.22, width: 0.11, tilt: 4 },
};

interface Hat {
  /** Centro de la base, en el dibujo original. */
  x: number;
  y: number;
  /** Ancho de la parte que abraza la cabeza. */
  width: number;
  tilt: number;
  /** El original mira a la izquierda. */
  flip?: boolean;
}

const HATS: Record<string, Hat> = {
  gorra: { x: 0.6, y: 0.76, width: 0.68, tilt: 0, flip: true },
  paja: { x: 0.45, y: 0.7, width: 0.62, tilt: -26 },
  copa: { x: 0.5, y: 0.78, width: 0.56, tilt: 0 },
  birrete: { x: 0.5, y: 0.76, width: 0.54, tilt: 0 },
  corona: { x: 0.5, y: 0.9, width: 0.74, tilt: 0 },
  flor: { x: 0.5, y: 0.78, width: 1.15, tilt: 0 },
  liston: { x: 0.5, y: 0.62, width: 1.1, tilt: 0 },
  hongo: { x: 0.5, y: 0.93, width: 0.7, tilt: 0 },
  nido: { x: 0.5, y: 0.8, width: 0.8, tilt: 0 },
  girasol: { x: 0.5, y: 0.78, width: 0.95, tilt: 0 },
  pluma: { x: 0.14, y: 0.86, width: 1, tilt: -20 },
  rosa: { x: 0.5, y: 0.72, width: 0.95, tilt: 0 },
  rescate: { x: 0.5, y: 0.57, width: 0.84, tilt: 0 },
  militar: { x: 0.48, y: 0.62, width: 0.8, tilt: 17 },
};

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

/** Coloca la base del sombrero sobre la cabeza. Null si no lleva. */
export function hatStyle(mount: string, hat: string | undefined): CSSProperties | null {
  const head = HEADS[mount];
  const h = hat === undefined ? undefined : HATS[hat];
  if (!head || !h) return null;
  const size = head.width / h.width;
  return {
    width: pct(size),
    left: pct(head.x - size * h.x),
    top: pct(head.y - size * h.y),
    transformOrigin: `${pct(h.x)} ${pct(h.y)}`,
    transform: `rotate(${head.tilt + h.tilt}deg)${h.flip ? " scaleX(-1)" : ""}`,
  };
}

export const stableImage = (id: string) => `/establo/${id}.svg`;
