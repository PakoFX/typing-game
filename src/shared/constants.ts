/** Puntos estilo F1 por puesto en la ronda. Índice 0 = 1er puesto. */
export const F1_POINTS: readonly number[] = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

export const MAX_PLAYERS = 100;
/** En ranked se queda corto a propósito: el Elo compara a cada quien con todos los demás. */
export const MAX_RANKED_PLAYERS = 6;
/** A partir de más de estos, la pista y los poderes cambian para que se pueda jugar. */
export const CROWD = 8;

/** Colores de cuadra. Se reparten en este orden: los nuevos van al final. */
export const SILK_COLORS: readonly { hex: string; name: string }[] = [
  { hex: "#e63946", name: "Rojo" }, { hex: "#457b9d", name: "Azul" }, { hex: "#2a9d8f", name: "Verde azulado" },
  { hex: "#e9c46a", name: "Amarillo" }, { hex: "#9d4edd", name: "Morado" }, { hex: "#f4a261", name: "Naranja" },
  { hex: "#ff70b8", name: "Rosa" }, { hex: "#8fd43a", name: "Verde limón" },
  { hex: "#4cc9f0", name: "Celeste" }, { hex: "#4361ee", name: "Azul rey" },
];

/** Lo más que se puede elegir en «Por vidas». */
export const MAX_LIVES = 10;

/** Las de «según dificultad». */
export const LIVES_BY_DIFFICULTY: Record<string, number> = {
  facil: 1,
  normal: 3,
  dificil: 5,
};

/** Techo físico de tecleo: ~600 WPM. Cota anti-speedhack de la fase 4. */
export const MIN_MS_PER_CHAR = 20;

export const MAX_CHAT_LENGTH = 200;
export const MAX_NICKNAME_LENGTH = 15;
