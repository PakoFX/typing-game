import { MIN_MS_PER_CHAR } from "../../../shared/constants";
import { decodeKeyEvents, MAX_POINTS } from "../../../shared/protocol";
import { applyEvent, initialState, type TypingConfig } from "../../../shared/typing-rules";
import type { SlotRun } from "./types";

const MAX_LOGGED_ERRORS = 512;

export function newRun(config: TypingConfig): SlotRun {
  return {
    typing: initialState(config),
    lastN: 0,
    clock: 0,
    lastAt: 0,
    status: null,
    finishMs: null,
    finishSeq: null,
    exitSeq: null,
    charTimes: [],
    errorLog: [],
    points: 0,
    shield: false,
  };
}

/**
 * El único camino por el que avanza una carrera. El índice se DERIVA aquí
 * contra la copia del servidor de la frase; el cliente no lo reporta, así que
 * no puede saltar ni mentir sobre su WPM.
 *
 * Devuelve `false` si algo del frame no se aplicó. Quien llama debe entonces
 * mandar una corrección: descartar en silencio dejaba al cliente prediciendo
 * para siempre sobre un avance que aquí no existía.
 */
export function applyFrame(
  run: SlotRun,
  config: TypingConfig,
  frame: { n: number; ev: number[] },
  elapsed: number,
): boolean {
  if (frame.n !== run.lastN + 1) return false; // se perdió un frame
  run.lastN = frame.n;
  let exact = true;

  for (const event of decodeKeyEvents(frame.ev, run.clock)) {
    run.clock = event.at;

    // Techo físico: nadie teclea tan rápido como para ir por delante de esto.
    if (event.code >= 0 && (run.typing.index + 1) * MIN_MS_PER_CHAR > elapsed) return false;

    // El reloj del cliente no puede adelantar al del servidor ni retroceder.
    const at = Math.max(run.lastAt, Math.min(event.at, elapsed));
    const before = run.typing;
    run.typing = applyEvent(config, before, { at, code: event.code });
    run.lastAt = at;
    // Con el reloj recortado, los dos pueden discrepar sobre si el tropiezo ya
    // había terminado: ante la duda, manda el estado oficial.
    if (at !== event.at && before.trippedUntil !== null) exact = false;
    // La racha solo crece al cerrar una palabra sin errores. Fallar no quita los puntos ya ganados.
    if (run.typing.streak > before.streak) run.points = Math.min(MAX_POINTS, (run.points ?? 0) + 1);

    if (run.typing.index > before.index) run.charTimes.push(at);
    else if (run.typing.errors > before.errors && run.errorLog.length < MAX_LOGGED_ERRORS) {
      run.errorLog.push([run.typing.index, at]);
    }
    if (run.typing.done) break;
  }
  return exact;
}

/** Prepara la época siguiente: el cliente vuelve a contar frames y tiempo desde cero. */
export function resetEpoch(run: SlotRun) {
  run.lastN = 0;
  run.clock = 0;
}
