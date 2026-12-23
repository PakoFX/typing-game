import { charsOf } from "./typing-rules";
import { computeAccuracy } from "./wpm";

export interface KeyCount {
  ch: string;
  hits: number;
  misses: number;
}

export function countKeys(text: string, charsTyped: number, errorIndexes: readonly number[]): KeyCount[] {
  const chars = charsOf(text);
  const counts = new Map<string, KeyCount>();
  function add(index: number, field: "hits" | "misses") {
    const ch = chars[index]?.toLowerCase();
    if (!ch || ch === " ") return;
    let count = counts.get(ch);
    if (!count) {
      count = { ch, hits: 0, misses: 0 };
      counts.set(ch, count);
    }
    count[field]++;
  }

  const progress = Math.min(chars.length, Math.max(0, Math.trunc(charsTyped)));
  for (let i = 0; i < progress; i++) add(i, "hits");
  // En una ronda inconclusa puede haber fallos en la siguiente tecla pendiente.
  for (const index of errorIndexes) if (index <= progress) add(index, "misses");
  return [...counts.values()];
}

export type WeakKey = KeyCount & { accuracy: number };

export function weakKeys(stats: readonly KeyCount[]): WeakKey[] {
  // Para ordenar, partimos de 19 aciertos y un fallo. Mostramos la precisión real.
  const risk = ({ hits, misses }: KeyCount) => (misses + 1) / (hits + misses + 20);
  return stats
    .filter(({ hits, misses }) => hits + misses >= 10 && misses > 0)
    .sort((a, b) => risk(b) - risk(a) || b.misses - a.misses)
    .slice(0, 5)
    .map(row => ({ ...row, accuracy: computeAccuracy(row.hits, row.misses) }));
}
