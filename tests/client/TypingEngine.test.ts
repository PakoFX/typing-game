import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { TypingEngine, type KeyFrame } from "../../src/client/engine/TypingEngine";
import { initialState } from "../../src/shared/typing-rules";

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

function setup(text: string) {
  const input = Object.assign(new EventTarget(), { value: "" });
  const frames: KeyFrame[] = [];
  const config = { text, mode: "normal" as const, lives: 0 };
  let now = 100;
  let online = true;
  const initial = initialState(config);
  const engine = new TypingEngine({
    config, now: () => now, canType: () => online, onState() {},
    official: { epoch: 3, typing: initial }, onFrame: frame => frames.push(frame),
  });
  engine.attach(input as HTMLInputElement);
  const emit = (type: string, inputType = "") => {
    input.dispatchEvent(Object.assign(new Event(type), { inputType }));
  };
  /** Deja el campo como lo dejaría el teclado y avisa. */
  const field = (value: string) => { input.value = value; emit("input"); };
  return {
    engine, input, frames, initial, emit, field,
    type: (data: string) => field(input.value + data),
    time: (at: number) => { now = at; },
    disconnect: () => { online = false; },
  };
}

test("correction descarta el lote pendiente y restaura todo el estado", () => {
  const { engine, frames, initial, type, time } = setup("abc");
  type("a");
  jest.advanceTimersByTime(80);
  type("bx");
  const typing = { ...initial, index: 1, errors: 3, errorsInWord: 3,
    mistakeInWord: true, state: "tripped" as const, trippedUntil: 1200 };
  engine.correct({ epoch: 7, typing });
  expect(engine.getState()).toEqual(typing);
  time(1100);
  type("b");
  expect(engine.getState().index).toBe(1);
  jest.advanceTimersByTime(80);
  time(1200);
  type("b");
  time(1199);
  type("c");
  expect(frames).toEqual([
    { epoch: 3, n: 1, ev: [100, 97] },
    { epoch: 7, n: 1, ev: [1100, 98] },
    { epoch: 7, n: 2, ev: [100, 98, 0, 99] },
  ]);
  engine.detach();
});

test("correction en la meta reabre la última letra y respeta done oficial", () => {
  const { engine, frames, initial, type, time } = setup("ab");
  type("ab");
  expect(engine.getState().done).toBe(true);
  engine.correct({ epoch: 4, typing: { ...initial, index: 1 } });
  time(960);
  type("b");
  expect(frames[1]).toEqual({ epoch: 4, n: 1, ev: [960, 98] });
  engine.correct({ epoch: 5, typing: { ...initial, done: true, outcome: "eliminated" } });
  type("a");
  jest.advanceTimersByTime(100);
  expect(engine.getState().index).toBe(0);
  expect(frames).toHaveLength(2);
  engine.detach();
});

test("detach repetido elimina listeners, intervalos y pendientes", () => {
  const { engine, frames, type } = setup("ab");
  type("a");
  engine.detach();
  engine.detach();
  type("b");
  jest.advanceTimersByTime(500);
  expect(engine.getState().index).toBe(1);
  expect(frames).toHaveLength(0);
  expect(jest.getTimerCount()).toBe(0);
});

test("ñ, tilde compuesta, emoji y barra se confirman una vez", () => {
  const { engine, frames, emit, field, type } = setup("ñéá🏇/a");
  type("ñ");
  emit("compositionstart");
  field("ñ´");
  field("ñe\u0301");
  emit("compositionend");
  emit("input");
  type("a\u0301");
  type("🏇/a");
  expect(engine.getState()).toMatchObject({ index: 6, done: true, errors: 0 });
  expect(frames[0]!.ev).toHaveLength(12);
  engine.detach();
});

test("un teclado que compone palabras cuenta cada letra, también la primera", () => {
  const { engine, input, emit, field } = setup("contiene billones de");
  let before = "";
  for (const word of ["contiene", "billones", "de"]) {
    emit("compositionstart");
    for (let i = 1; i <= word.length; i++) {
      field(before + word.slice(0, i));
      expect(engine.getState()).toMatchObject({ index: before.length + i, errors: 0 });
    }
    emit("compositionend");
    before += word;
    if (word !== "de") field(before += " ");
    // Vaciar el campo a media carrera es lo que descontrolaba al teclado.
    expect(input.value).toBe(before);
  }
  expect(engine.getState()).toMatchObject({ done: true, errors: 0 });
  engine.detach();
});

test("la autocorrección no repite letras ya contadas", () => {
  for (const steps of [["contiene "], ["", "contiene "]]) {
    const { engine, field, type } = setup("contiene mil");
    for (const ch of "contxiene") type(ch);
    expect(engine.getState()).toMatchObject({ index: 8, errors: 1 });
    for (const value of steps) field(value);
    expect(engine.getState()).toMatchObject({ index: 9, errors: 1 });
    type("m");
    expect(engine.getState()).toMatchObject({ index: 10, errors: 1 });
    engine.detach();
  }
});

test("si el teclado pone el acento, cuentan también las letras que siguen", () => {
  const { engine, field, type } = setup("había una");
  for (const ch of "habia") type(ch);
  expect(engine.getState()).toMatchObject({ index: 3, errors: 2 });
  field("había ");
  type("u");
  expect(engine.getState()).toMatchObject({ index: 7, errors: 2 });
  engine.detach();
});

test("reescribir una palabra de una letra no la cuenta dos veces", () => {
  const { engine, field, type } = setup("y el");
  type("y");
  field("");
  field("y ");
  expect(engine.getState()).toMatchObject({ index: 2, errors: 0 });
  engine.detach();
});

test("un apóstrofo dentro de una palabra cuenta al momento", () => {
  const { engine, emit, field } = setup("it's");
  emit("compositionstart");
  field("i");
  field("it");
  field("it'");
  expect(engine.getState()).toMatchObject({ index: 3, errors: 0 });
  engine.detach();
});

test("la u vale por ü, y la ü también; lo demás sigue siendo exacto", () => {
  for (const [typed, errors] of [["Antigu", 0], ["Antigü", 0], ["Antigo", 1]] as const) {
    const { engine, frames, type } = setup("Antigüe");
    for (const ch of typed) type(ch);
    expect(engine.getState()).toMatchObject({ index: errors ? 5 : 6, errors });
    jest.advanceTimersByTime(80);
    expect(frames[0]!.ev.at(-1)).toBe(errors ? -1 : "ü".codePointAt(0)!);
    engine.detach();
  }
  const { engine, type } = setup("ú");
  type("u");
  expect(engine.getState()).toMatchObject({ index: 0, errors: 1 });
  engine.detach();
});

test("si el teclado corrige la u a ü, no se cuenta de nuevo", () => {
  const { engine, field, type } = setup("Antigüedad que");
  for (const ch of "Antiguedad") type(ch);
  field("Antigüedad ");
  type("q");
  expect(engine.getState()).toMatchObject({ index: 12, errors: 0 });
  engine.detach();
});

test("un acento pulsado aparte cuenta con su letra, llegue como llegue", () => {
  const ways: ((k: ReturnType<typeof setup>) => void)[] = [
    // El navegador suelta el acento a medias y entrega la vocal sola.
    ({ input, emit, field, type }) => {
      emit("compositionstart");
      field(`${input.value}´`);
      field(input.value.slice(0, -1));
      emit("compositionend");
      type("o");
    },
    ({ type }) => { type("´"); type("´"); type("o"); }, // tecla muerta dos veces
    ({ type }) => type("´o"),
    ({ input, type }) => {
      input.dispatchEvent(Object.assign(new Event("keydown"), { key: "Dead" }));
      type("o");
    },
  ];
  for (const way of ways) {
    const kit = setup("ión");
    kit.type("i");
    way(kit);
    expect(kit.engine.getState()).toMatchObject({ index: 2, errors: 0 });
    kit.type("n");
    expect(kit.engine.getState()).toMatchObject({ done: true, errors: 0 });
    kit.engine.detach();
  }
});

test("sin pulsar el acento, o con otra letra, sigue siendo error", () => {
  const { engine, type } = setup("óo");
  type("o");
  type("´a");
  expect(engine.getState()).toMatchObject({ index: 0, errors: 2 });
  type("´o");
  type("o");
  expect(engine.getState()).toMatchObject({ done: true, errors: 2 });
  engine.detach();
});

test("borrar un error y escribir la letra correcta sigue la carrera", () => {
  const { engine, field, type } = setup("abc");
  type("a");
  type("x");
  field("a");
  type("b");
  expect(engine.getState()).toMatchObject({ index: 2, errors: 1 });
  engine.detach();
});

test("pegar texto no avanza y se puede seguir tecleando", () => {
  const { engine, input, emit, type } = setup("abc");
  type("a");
  input.value += "bc";
  emit("input", "insertFromPaste");
  expect(engine.getState()).toMatchObject({ index: 1, errors: 0 });
  type("b");
  expect(engine.getState()).toMatchObject({ index: 2, errors: 0 });
  engine.detach();
});

test("sin conexión no hay predicción", () => {
  const { engine, disconnect, type } = setup("a");
  disconnect();
  type("a");
  expect(engine.getState().index).toBe(0);
  engine.detach();
});

test("lo escrito antes de una correction no se reenvía", () => {
  const { engine, frames, initial, emit, field, type } = setup("ñu");
  emit("compositionstart");
  field("ñ");
  engine.correct({ epoch: 4, typing: initial });
  emit("compositionend");
  expect(engine.getState().index).toBe(0);
  type("ñ");
  expect(engine.getState().index).toBe(1);
  jest.advanceTimersByTime(80);
  expect(frames).toEqual([{ epoch: 4, n: 1, ev: [100, 241] }]);
  engine.detach();
});
