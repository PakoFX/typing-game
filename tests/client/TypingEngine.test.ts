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
  function emit(type: string, data = "", inputType = "insertText") {
    input.dispatchEvent(Object.assign(new Event(type), { data, inputType }));
  }
  return {
    engine, frames, initial, emit,
    type: (data: string) => emit("input", data),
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

test("ñ, tilde compuesta, reemplazo, emoji y barra se confirman una vez", () => {
  const { engine, frames, emit, type } = setup("ñéá🏇/a");
  emit("beforeinput", "ñ");
  type("ñ");
  emit("compositionstart");
  emit("input", "e", "insertCompositionText");
  emit("compositionend", "e\u0301");
  emit("beforeinput", "é");
  type("é");
  emit("input", "a\u0301", "insertReplacementText");
  type("🏇/a");
  expect(engine.getState()).toMatchObject({ index: 6, done: true, errors: 0 });
  expect(frames[0]!.ev).toHaveLength(12);
  engine.detach();
});

test("sin conexión no hay predicción", () => {
  const { engine, disconnect, type } = setup("a");
  disconnect();
  type("a");
  expect(engine.getState().index).toBe(0);
  engine.detach();
});

test("una composición iniciada en otra época no se reenvía tras correction", () => {
  const { engine, frames, initial, emit, type } = setup("ñ");
  emit("compositionstart");
  engine.correct({ epoch: 4, typing: initial });
  emit("compositionend", "ñ");
  type("ñ");
  expect(engine.getState().index).toBe(0);
  emit("keydown");
  type("ñ");
  expect(frames).toEqual([{ epoch: 4, n: 1, ev: [100, 241] }]);
  engine.detach();
});
