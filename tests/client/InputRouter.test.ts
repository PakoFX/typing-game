import { afterEach, expect, test } from "bun:test";
import { InputRouter } from "../../src/client/engine/InputRouter";

const original = Object.getOwnPropertyDescriptor(globalThis, "document");
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "document", original);
  else Reflect.deleteProperty(globalThis, "document");
});

function setup(withChat: boolean) {
  const body = {};
  const doc = Object.assign(new EventTarget(), { body, activeElement: body });
  Object.assign(globalThis, { document: doc });
  const input = { focus() { doc.activeElement = input; } } as HTMLInputElement;
  const chat = { focus() { doc.activeElement = chat; } } as HTMLInputElement;
  let running = false;
  const router = new InputRouter({
    getHiddenInput: () => input,
    getChatInput: withChat ? () => chat : undefined,
    isRaceRunning: () => running,
  });
  router.attach();
  router.setMode("typing");
  function key(key: string, shiftKey = false, isComposing = false) {
    const e = Object.assign(new Event("keydown", { cancelable: true }), { key, shiftKey, isComposing });
    doc.dispatchEvent(e);
    return e.defaultPrevented;
  }
  return { doc, router, key, input, chat, start() { running = true; router.setMode("typing"); } };
}

test("la salida recupera el foco, el chat conserva las teclas y Tab permite salir", () => {
  const { doc, router, key, input, chat, start } = setup(true);
  expect(key("Tab")).toBe(false);
  start();
  expect(doc.activeElement).toBe(input);
  expect(key("Tab", true)).toBe(false);
  expect(key("Tab", false, true)).toBe(false);
  expect(key("Tab")).toBe(true);
  key("x");
  expect(doc.activeElement).toBe(chat);
  expect(key("Tab")).toBe(false);
  expect(key("Tab", true)).toBe(false);
  router.detach();
});

test("Solo no cambia de modo con barra o Tab", () => {
  const { router, key, start } = setup(false);
  start();
  expect(key("/")).toBe(false);
  expect(key("Tab")).toBe(false);
  expect(router.getMode()).toBe("typing");
  router.detach();
});
