import { afterEach, expect, test } from "bun:test";
import { fetcher, post } from "../../src/client/lib/api";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

test("GET y POST rechazan errores HTTP antes de entregar datos", async () => {
  for (const status of [401, 403, 500]) {
    Object.assign(globalThis, { fetch: async () => Response.json({ error: "Error de prueba" }, { status }) });
    await expect(fetcher("/prueba")).rejects.toThrow("Error de prueba");
    await expect(post("/prueba")).rejects.toThrow("Error de prueba");
  }
});

test("una respuesta sin JSON se puede tratar como error", async () => {
  Object.assign(globalThis, { fetch: async () => new Response("<html>") });
  await expect(fetcher("/prueba")).rejects.toThrow("Respuesta del servidor no válida");
  await expect(post("/prueba")).rejects.toThrow("Respuesta del servidor no válida");
});
