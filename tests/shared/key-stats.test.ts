import { expect, test } from "bun:test";
import { countKeys, weakKeys } from "../../src/shared/key-stats";

test("cuenta puntos de código, unifica mayúsculas y atribuye cada fallo a la tecla esperada", () => {
  expect(countKeys("Ñ 🐎ñÁ", 5, [0, 1, 2, 2, 3, -1, 5, 99])).toEqual([
    { ch: "ñ", hits: 2, misses: 2 },
    { ch: "🐎", hits: 1, misses: 2 },
    { ch: "á", hits: 1, misses: 0 },
  ]);
});

test("solo cuenta el avance y admite fallos en la tecla pendiente", () => {
  expect(countKeys("ABC", 1, [1, 2])).toEqual([
    { ch: "a", hits: 1, misses: 0 },
    { ch: "b", hits: 0, misses: 1 },
  ]);
  expect(countKeys("", 2, [0])).toEqual([]);
});

test("descarta muestras pequeñas y teclas sin errores", () => {
  expect(weakKeys([{ ch: "q", hits: 0, misses: 2 }, { ch: "a", hits: 50, misses: 0 }])).toEqual([]);
});

test("suaviza al ordenar y muestra el porcentaje observado", () => {
  expect(weakKeys([{ ch: "a", hits: 7, misses: 3 }, { ch: "b", hits: 80, misses: 20 }])).toEqual([
    { ch: "b", hits: 80, misses: 20, accuracy: 0.8 },
    { ch: "a", hits: 7, misses: 3, accuracy: 0.7 },
  ]);
});
