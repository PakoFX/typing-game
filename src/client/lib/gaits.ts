import type { CSSProperties } from "react";
import { DEFAULT_MOUNT } from "../../shared/stable";

/**
 * Cómo corre cada montura. Los dibujos son una sola pieza, así que se recortan
 * las patas, alas o colas y se mueven aparte sobre el resto del cuerpo.
 * Las medidas son porcentajes del dibujo, ya mirando a la derecha.
 */

/** Movimiento del cuerpo entero; cada uno es un `@keyframes gait-*`. */
type Gait =
  | "gallop" | "trot" | "lumber" | "hop" | "leap" | "waddle" | "scurry" | "scuttle" | "sidle" | "buck"
  | "fly" | "buzz" | "flutter" | "swim" | "glide" | "pulse" | "crawl" | "slither" | "swing" | "roll";

/** Movimiento de una pieza; cada uno es un `@keyframes part-*`. */
type Move = "leg" | "step" | "flap" | "fold" | "sway" | "fin";

interface Part {
  move: Move;
  /** Recorte: izquierda, arriba, derecha, abajo. */
  box: readonly [number, number, number, number];
  /** Punto del que cuelga. */
  pivot: readonly [number, number];
  /** Desfase, en fracción de zancada. */
  phase: number;
}

interface Run {
  gait: Gait;
  /** Lo que dura una zancada, en ms. */
  beat: number;
  parts: Part[];
}

/** Orden en que pisan cuatro patas, de atrás hacia delante. */
const FOOTFALL: Partial<Record<Gait, readonly number[]>> = {
  gallop: [0, 0.12, 0.5, 0.62],
  hop: [0, 0.06, 0.5, 0.56],
  lumber: [0, 0.5, 0.25, 0.75],
};
const TROT = [0, 0.5, 0.5, 0];

const run = (gait: Gait, beat: number, ...parts: Part[]): Run => ({ gait, beat, parts });

/** Patas: todo lo que hay bajo la cadera, repartido en columnas. */
function legs(gait: Gait, beat: number, hip: number, ...columns: [number, number][]): Run {
  const order = columns.length === 4 ? FOOTFALL[gait] ?? TROT : columns.map((_, i) => (i % 2) / 2);
  const move = gait === "lumber" || gait === "waddle" ? "step" : "leg";
  return run(gait, beat, ...columns.map(([x0, x1], i): Part => ({
    move, box: [x0, hip, x1, 100], pivot: [(x0 + x1) / 2, hip], phase: order[i]!,
  })));
}

const part = (move: Move, box: Part["box"], pivot: Part["pivot"], phase = 0): Part => ({ move, box, pivot, phase });
const plus = (base: Run, ...parts: Part[]): Run => ({ ...base, parts: [...base.parts, ...parts] });

export const RUNS: Record<string, Run> = {
  // De cuatro patas, a galope
  caballo: legs("gallop", 420, 72, [22, 56], [56, 88]),
  potro: legs("gallop", 400, 70, [24, 56], [56, 95]),
  cebra: legs("gallop", 380, 67, [8, 23], [23, 40], [42, 57], [57, 72]),
  "perro-rescate": legs("gallop", 340, 70, [6, 24], [24, 43], [44, 64], [68, 85]),
  "gato-negro": legs("gallop", 310, 73, [2, 17], [17, 36], [46, 63], [63, 76]),
  tigre: legs("gallop", 360, 74, [20, 34], [34, 48], [54, 71], [71, 89]),
  leopardo: legs("gallop", 290, 74, [20, 36], [36, 50], [54, 71], [71, 89]),
  jirafa: legs("gallop", 560, 68, [20, 31], [31, 43], [43, 54], [54, 64]),
  bisonte: legs("gallop", 500, 74, [7, 23], [23, 40], [41, 61], [61, 76]),
  bufalo: legs("gallop", 520, 73, [5, 22], [22, 36], [38, 55], [55, 70]),
  // Al trote
  perro: legs("trot", 360, 76, [18, 40], [40, 57], [57, 80]),
  gato: legs("trot", 340, 78, [20, 34], [34, 46], [46, 60], [60, 72]),
  poodle: legs("trot", 320, 78, [10, 32], [36, 56], [56, 76]),
  camello: legs("trot", 540, 68, [8, 19], [19, 32], [38, 50], [50, 62]),
  bactriano: legs("trot", 580, 70, [8, 20], [20, 34], [38, 52], [52, 63]),
  llama: legs("trot", 420, 72, [14, 25], [25, 37], [40, 50], [50, 62]),
  vaca: legs("trot", 520, 73, [9, 22], [22, 36], [41, 52], [52, 64]),
  buey: legs("trot", 560, 72, [12, 23], [23, 35], [46, 58], [58, 72]),
  cerdo: legs("trot", 330, 77, [12, 29], [30, 47], [48, 66], [70, 87]),
  oveja: legs("trot", 370, 82, [12, 32], [32, 48], [49, 65], [65, 80]),
  carnero: legs("trot", 400, 80, [13, 26], [26, 41], [45, 61], [61, 76]),
  zorrillo: plus(legs("trot", 390, 80, [34, 51], [52, 67], [67, 80]), part("sway", [4, 2, 58, 34], [48, 34])),
  mapache: legs("trot", 350, 78, [12, 30], [30, 48], [48, 66], [66, 87]),
  tejon: legs("trot", 370, 78, [12, 27], [27, 42], [52, 68], [68, 80]),
  rinoceronte: legs("trot", 460, 74, [1, 20], [20, 33], [33, 49], [49, 66]),
  // Pesados
  elefante: legs("lumber", 860, 72, [17, 34], [34, 50], [56, 74]),
  mamut: legs("lumber", 940, 78, [5, 23], [23, 40], [41, 57], [57, 74]),
  hipopotamo: legs("lumber", 700, 76, [8, 21], [21, 37], [40, 56], [56, 72]),
  gorila: legs("lumber", 640, 75, [5, 28], [32, 48], [48, 65], [70, 91]),
  cuellilargo: legs("lumber", 1000, 80, [26, 47], [58, 74], [74, 87]),
  tortuga: legs("lumber", 1100, 77, [5, 27], [27, 55], [62, 90]),
  dinosaurio: legs("lumber", 560, 72, [24, 42], [42, 73]),
  oso: run("lumber", 680),
  "oso-polar": run("lumber", 760),
  // A saltos
  conejo: run("hop", 430, part("sway", [20, 2, 66, 32], [50, 34])),
  rana: run("hop", 620),
  canguro: run("hop", 560, part("leg", [24, 62, 52, 98], [38, 62]), part("sway", [0, 58, 24, 74], [24, 60], 0.5)),
  venado: legs("hop", 480, 68, [23, 35], [35, 50], [52, 64], [64, 76]),
  cabra: legs("hop", 440, 74, [17, 30], [30, 45], [45, 57], [57, 70]),
  ardilla: run("hop", 360, part("sway", [2, 24, 36, 58], [31, 62])),
  mono: run("hop", 460, part("sway", [2, 2, 31, 62], [20, 66])),
  grillo: run("hop", 390, part("leg", [52, 78, 94, 96], [66, 78])),
  pajaro: legs("hop", 330, 78, [46, 61], [61, 76]),
  cuervo: legs("hop", 400, 78, [46, 61], [61, 76]),
  buho: run("hop", 520, part("flap", [14, 46, 28, 88], [28, 48]), part("flap", [72, 46, 86, 88], [72, 48])),
  // Solo se les ve la cabeza: el galope lo lleva ella entera
  unicornio: run("gallop", 390),
  lobo: run("gallop", 350),
  zorro: run("gallop", 320),
  leon: run("gallop", 440),
  alce: run("gallop", 540),
  jabali: run("gallop", 300),
  hamster: run("scurry", 200),
  koala: run("swing", 820),
  panda: run("roll", 1300),
  // Dos patas
  dodo: legs("waddle", 520, 84, [40, 60]),
  pollito: plus(legs("waddle", 260, 84, [28, 50], [50, 72]),
    part("flap", [1, 46, 20, 70], [20, 52]), part("flap", [80, 46, 99, 70], [80, 52])),
  cascaron: run("waddle", 440, part("flap", [1, 42, 18, 66], [18, 48]), part("flap", [82, 42, 99, 66], [82, 48])),
  gallina: run("waddle", 300),
  gallo: legs("waddle", 340, 80, [38, 63], [63, 90]),
  pavo: legs("waddle", 480, 83, [38, 66]),
  pavorreal: legs("waddle", 600, 81, [40, 58]),
  pato: legs("waddle", 380, 78, [38, 53], [53, 72]),
  ganso: legs("waddle", 420, 81, [23, 43], [46, 67]),
  pinguino: legs("waddle", 400, 89, [34, 51], [51, 70]),
  perico: legs("waddle", 360, 83, [36, 52], [52, 82]),
  flamenco: legs("waddle", 640, 58, [36, 60]),
  castor: plus(legs("waddle", 460, 84, [32, 53], [53, 74]), part("sway", [1, 40, 28, 74], [30, 64])),
  // Chicos y rápidos
  raton: run("scurry", 170, part("sway", [8, 82, 62, 100], [30, 82])),
  rata: run("scurry", 190, part("sway", [0, 80, 68, 100], [24, 80])),
  erizo: legs("scurry", 220, 83, [26, 52], [54, 78]),
  hormiga: legs("scuttle", 180, 72, [44, 53], [53, 61], [61, 72], [72, 92]),
  arana: run("scuttle", 240, part("leg", [0, 32, 32, 98], [36, 56]), part("leg", [68, 32, 100, 98], [64, 56], 0.5)),
  catarina: run("scuttle", 260, part("leg", [6, 40, 16, 82], [18, 60]), part("leg", [79, 12, 94, 96], [77, 55], 0.5)),
  cucaracha: run("scuttle", 140, part("leg", [4, 24, 28, 60], [30, 50]), part("leg", [67, 46, 90, 98], [65, 60], 0.5)),
  escarabajo: run("scuttle", 280, part("leg", [2, 30, 19, 74], [21, 56]), part("leg", [76, 6, 92, 60], [74, 40], 0.5),
    part("leg", [44, 74, 68, 98], [56, 74], 0.25)),
  escorpion: run("scuttle", 300, part("leg", [8, 38, 29, 66], [31, 52]), part("leg", [67, 38, 88, 56], [65, 50], 0.5),
    part("sway", [24, 0, 64, 27], [40, 28])),
  langosta: run("scuttle", 340, part("leg", [12, 48, 37, 82], [39, 60]), part("leg", [63, 48, 88, 82], [61, 60], 0.5),
    part("sway", [14, 2, 36, 44], [38, 46]), part("sway", [64, 2, 86, 44], [62, 46], 0.5)),
  cangrejo: run("sidle", 360, part("leg", [0, 46, 25, 94], [27, 62]), part("leg", [75, 46, 100, 94], [73, 62], 0.5)),
  burro: run("buck", 520, part("leg", [2, 16, 24, 58], [28, 34]), part("leg", [52, 80, 74, 98], [64, 80], 0.5)),
  // Por el aire
  paloma: run("fly", 420, part("flap", [2, 10, 58, 40], [48, 44])),
  aguila: run("fly", 620, part("flap", [4, 16, 44, 56], [48, 44])),
  murcielago: run("fly", 300, part("flap", [0, 16, 38, 84], [40, 46]), part("flap", [61, 16, 100, 84], [59, 46])),
  fenix: run("fly", 540, part("fold", [5, 0, 42, 68], [44, 50]), part("fold", [62, 0, 96, 68], [60, 50])),
  mariposa: run("flutter", 280, part("fold", [0, 14, 42, 94], [45, 55]), part("fold", [54, 14, 100, 94], [51, 55])),
  abeja: run("buzz", 110, part("flap", [6, 4, 58, 38], [44, 44])),
  mosca: run("buzz", 90, part("flap", [55, 1, 84, 38], [62, 42]), part("flap", [5, 20, 28, 58], [34, 56])),
  mosquito: run("buzz", 80, part("flap", [2, 8, 50, 44], [54, 50])),
  dragon: run("slither", 760),
  // Por el agua
  pez: run("swim", 380, part("fin", [0, 38, 18, 82], [20, 58])),
  "pez-tropical": run("swim", 340, part("fin", [0, 26, 16, 76], [18, 52])),
  "pez-globo": run("pulse", 520, part("fin", [0, 26, 18, 60], [20, 44])),
  tiburon: run("swim", 480, part("fin", [38, 70, 88, 98], [56, 68])),
  ballena: run("swim", 1000, part("sway", [12, 1, 42, 34], [26, 36])),
  cachalote: run("swim", 900, part("sway", [12, 1, 41, 34], [26, 36])),
  delfin: run("leap", 620, part("fin", [38, 70, 70, 98], [52, 68])),
  orca: run("leap", 780, part("fin", [28, 72, 56, 98], [43, 70])),
  foca: run("crawl", 480, part("sway", [1, 22, 31, 46], [26, 50])),
  nutria: run("glide", 640, part("sway", [12, 20, 30, 42], [26, 44])),
  cisne: run("glide", 900),
  camaron: run("swim", 260, part("leg", [44, 70, 90, 92], [66, 70]), part("fin", [0, 74, 30, 96], [16, 72])),
  medusa: run("pulse", 820, part("sway", [2, 44, 90, 100], [56, 42])),
  pulpo: run("pulse", 640, ...legs("trot", 1, 72, [5, 35], [35, 58], [58, 92]).parts),
  calamar: run("pulse", 460, part("sway", [54, 70, 100, 100], [64, 66]), part("sway", [1, 50, 28, 74], [32, 74], 0.5)),
  // Arrastrándose
  oruga: run("crawl", 620),
  gusano: run("crawl", 540),
  caracol: run("crawl", 1200),
  serpiente: run("slither", 440),
  cocodrilo: run("slither", 520, part("sway", [20, 0, 88, 24], [42, 26])),
  lagartija: run("slither", 260, part("leg", [11, 28, 30, 52], [33, 46]), part("leg", [40, 13, 57, 33], [54, 36], 0.5),
    part("leg", [72, 36, 87, 62], [70, 50], 0.5), part("leg", [47, 68, 66, 88], [48, 66])),
  // Colgados
  perezoso: run("swing", 1500),
  orangutan: run("swing", 700, part("sway", [74, 34, 100, 82], [72, 42])),
};

const at = (x: number, y: number) => `${x}% ${y}%`;

/** El hueco se mete un poco bajo la pieza, del lado del que cuelga, para que no se vea la costura. */
const SEAM = 4;
function hole({ box: [x0, y0, x1, y1], pivot: [px, py] }: Part): string[] {
  const l = px <= x0 ? x0 + SEAM : x0, r = px >= x1 ? x1 - SEAM : x1;
  const t = py <= y0 ? y0 + SEAM : y0, b = py >= y1 ? y1 - SEAM : y1;
  return [at(l, t), at(r, t), at(r, b), at(l, b), at(l, t), at(0, 0)];
}

export interface Figure {
  gait: CSSProperties;
  body: CSSProperties;
  parts: CSSProperties[];
}

const figures = new Map<string, Figure>();

/** Estilos listos para pintar: se calculan una vez, porque la pista se redibuja varias veces por segundo. */
export function figureOf(mount: string): Figure {
  const known = figures.get(mount);
  if (known) return known;
  const { gait, beat, parts } = RUNS[mount] ?? RUNS[DEFAULT_MOUNT]!;
  const figure: Figure = {
    gait: { "--gait": `gait-${gait}`, "--beat": `${beat}ms` } as CSSProperties,
    body: parts.length === 0 ? {} : {
      clipPath: `polygon(evenodd, ${[at(0, 0), at(100, 0), at(100, 100), at(0, 100), at(0, 0), ...parts.flatMap(hole)].join(", ")})`,
    },
    parts: parts.map(({ move, box: [x0, y0, x1, y1], pivot: [px, py], phase }) => ({
      "--part": `part-${move}`,
      clipPath: `inset(${y0}% ${100 - x1}% ${100 - y1}% ${x0}%)`,
      transformOrigin: at(px, py),
      animationDelay: `${-Math.round(phase * beat)}ms`,
    }) as CSSProperties),
  };
  figures.set(mount, figure);
  return figure;
}
