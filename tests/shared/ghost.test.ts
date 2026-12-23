import { describe, expect, test } from "bun:test";
import {
  decodeGhost, encodeGhost, ghostCharAt, MAX_GHOST_BYTES, type GhostRun,
} from "../../src/shared/ghost";

function runAleatorio(seed: number, chars = 200, errores = 20): GhostRun {
  let s = seed;
  const next = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const charTimes: number[] = [];
  let t = 0;
  for (let i = 0; i < chars; i++) {
    t += 40 + Math.floor(next() * 260); // intervalo humano típico
    charTimes.push(t);
  }
  const errors: [number, number][] = Array.from({ length: errores }, () => [
    Math.floor(next() * chars), Math.floor(next() * t),
  ]);
  return { charTimes, errors, durationMs: t };
}

describe("ida y vuelta", () => {
  test("decode(encode(x)) === x en 500 grabaciones aleatorias", () => {
    for (let seed = 1; seed <= 500; seed++) {
      const original = runAleatorio(seed);
      expect(decodeGhost(encodeGhost(original))).toEqual(original);
    }
  });

  test("aguanta una grabación vacía", () => {
    const vacia: GhostRun = { charTimes: [], errors: [], durationMs: 0 };
    expect(decodeGhost(encodeGhost(vacia))).toEqual(vacia);
  });

  test("aguanta pausas largas (varints multibyte)", () => {
    const run: GhostRun = { charTimes: [100, 50_000, 50_100], errors: [], durationMs: 50_100 };
    expect(decodeGhost(encodeGhost(run))).toEqual(run);
  });

  test("rechaza datos truncados en vez de devolver basura", () => {
    const bytes = encodeGhost(runAleatorio(1));
    expect(() => decodeGhost(bytes.slice(0, 8))).toThrow();
    expect(() => decodeGhost(bytes.slice(0, 20))).toThrow();
  });

  test("rechaza una versión desconocida", () => {
    const bytes = encodeGhost(runAleatorio(1));
    bytes[0] = 99;
    expect(() => decodeGhost(bytes)).toThrow();
  });
});

describe("validación de encodeGhost", () => {
  const base: GhostRun = { charTimes: [100, 200], errors: [[0, 50]], durationMs: 200 };

  test("rechaza más de 65535 charTimes", () => {
    const charTimes = new Array<number>(65536).fill(0);
    expect(() => encodeGhost({ charTimes, errors: [], durationMs: 0 })).toThrow();
  });

  test("rechaza más de 65535 errores", () => {
    const errors: [number, number][] = Array.from({ length: 65536 }, () => [0, 0]);
    expect(() => encodeGhost({ charTimes: [], errors, durationMs: 0 })).toThrow();
  });

  test("rechaza tiempos e índices no finitos o negativos", () => {
    expect(() => encodeGhost({ ...base, charTimes: [NaN] })).toThrow();
    expect(() => encodeGhost({ ...base, charTimes: [Infinity] })).toThrow();
    expect(() => encodeGhost({ ...base, charTimes: [-1] })).toThrow();
    expect(() => encodeGhost({ ...base, errors: [[NaN, 0]] })).toThrow();
    expect(() => encodeGhost({ ...base, errors: [[-1, 0]] })).toThrow();
    expect(() => encodeGhost({ ...base, errors: [[0, Infinity]] })).toThrow();
    expect(() => encodeGhost({ ...base, errors: [[0, -0.1]] })).toThrow();
    expect(() => encodeGhost({ ...base, durationMs: NaN })).toThrow();
    expect(() => encodeGhost({ ...base, durationMs: -1 })).toThrow();
  });

  test("rechaza charTimes que decrecen", () => {
    expect(() => encodeGhost({ charTimes: [200, 100], errors: [], durationMs: 200 })).toThrow();
  });

  test("acepta decimales redondeando cada tiempo absoluto sin derivar", () => {
    const run: GhostRun = {
      charTimes: [10.4, 20.6, 30.5],
      errors: [[1.2, 5.6]],
      durationMs: 30.5,
    };
    const decoded = decodeGhost(encodeGhost(run));
    expect(decoded.charTimes).toEqual([10, 21, 31]);
    expect(decoded.errors).toEqual([[1, 6]]);
    expect(decoded.durationMs).toBe(31);
  });
});

describe("validación de decodeGhost", () => {
  test("rechaza bytes sobrantes", () => {
    const bytes = encodeGhost(runAleatorio(1));
    const extra = new Uint8Array(bytes.length + 1);
    extra.set(bytes);
    extra[bytes.length] = 0;
    expect(() => decodeGhost(extra)).toThrow();
  });

  test("rechaza varints de más de 32 bits", () => {
    const cinco = new Uint8Array(12 + 5);
    const v5 = new DataView(cinco.buffer);
    v5.setUint8(0, 1);
    v5.setUint16(2, 1, true);
    v5.setUint32(4, 0xffffffff, true);
    cinco.set([0xff, 0xff, 0xff, 0xff, 0x10], 12);
    expect(() => decodeGhost(cinco)).toThrow();

    const seis = new Uint8Array(12 + 6);
    const v6 = new DataView(seis.buffer);
    v6.setUint8(0, 1);
    v6.setUint16(2, 1, true);
    v6.setUint32(4, 0xffffffff, true);
    seis.set([0xff, 0xff, 0xff, 0xff, 0x8f, 0x01], 12);
    expect(() => decodeGhost(seis)).toThrow();
  });

  test("rechaza durationMs menor que el último charTime (tolerancia 1 ms)", () => {
    const bytes = encodeGhost({ charTimes: [100], errors: [], durationMs: 100 });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    view.setUint32(4, 98, true);
    expect(() => decodeGhost(bytes)).toThrow();
    view.setUint32(4, 99, true);
    expect(decodeGhost(bytes).durationMs).toBe(99);
    view.setUint32(4, 100, true);
    expect(decodeGhost(bytes).durationMs).toBe(100);
  });
});

describe("tamaño", () => {
  test("una frase difícil cabe de sobra en el tope", () => {
    const bytes = encodeGhost(runAleatorio(7, 260, 40));
    expect(bytes.length).toBeLessThan(MAX_GHOST_BYTES);
    expect(bytes.length).toBeLessThan(1000); // ~1.6 B por carácter
  });

  test("ninguna grabación normal se acerca al tope", () => {
    for (let seed = 1; seed <= 200; seed++) {
      expect(encodeGhost(runAleatorio(seed, 300, 50)).length).toBeLessThan(MAX_GHOST_BYTES);
    }
  });
});

describe("ghostCharAt", () => {
  const times = [100, 200, 300, 400, 500];

  test("los extremos son exactos", () => {
    expect(ghostCharAt(times, 0)).toBe(0);
    expect(ghostCharAt(times, -50)).toBe(0);
    expect(ghostCharAt(times, 500)).toBe(times.length);
    expect(ghostCharAt(times, 99999)).toBe(times.length);
  });

  test("interpola entre caracteres, no salta", () => {
    const medio = ghostCharAt(times, 250);
    expect(medio).toBeGreaterThan(2);
    expect(medio).toBeLessThan(3);
  });

  test("nunca decrece", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const run = runAleatorio(seed, 60);
      let prev = -1;
      for (let t = 0; t <= run.durationMs + 500; t += 37) {
        const at = ghostCharAt(run.charTimes, t);
        expect(at).toBeGreaterThanOrEqual(prev);
        expect(Number.isFinite(at)).toBe(true);
        prev = at;
      }
    }
  });

  test("una grabación vacía devuelve 0", () => {
    expect(ghostCharAt([], 1000)).toBe(0);
  });

  test("un instante no finito devuelve 0", () => {
    expect(ghostCharAt(times, NaN)).toBe(0);
    expect(ghostCharAt(times, Infinity)).toBe(0);
    expect(ghostCharAt(times, -Infinity)).toBe(0);
  });
});
