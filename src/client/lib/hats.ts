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
