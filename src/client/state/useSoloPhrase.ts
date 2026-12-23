import { useCallback, useEffect, useState } from "react";
import { decodeGhost } from "../../shared/ghost";
import type { WeakKey } from "../../shared/key-stats";
import { decodeBase64, fetcher } from "../lib/api";

export interface SoloPhrase {
  id: string;
  text: string;
}

export type SoloSource =
  | { mode: "random"; difficulty: string }
  | { mode: "challenge"; ghostId: string }
  | { mode: "practice"; phrase?: SoloPhrase; exclude?: string };

interface Ghost {
  id: string;
  wpm: number;
  durationMs: number;
  data: string;
}

interface Challenge {
  phrase: SoloPhrase;
  ghost: Ghost;
  username: string;
}

function times(ghost: Ghost | null) {
  if (!ghost) return null;
  try {
    return decodeGhost(decodeBase64(ghost.data)).charTimes;
  } catch {
    return null;
  }
}

function loadPractice(signal: AbortSignal, exclude?: string) {
  const query = new URLSearchParams({ lang: "es" });
  if (exclude) query.set("exclude", exclude);
  return fetcher<{ weak: WeakKey[]; phrase: SoloPhrase }>(`/api/practice?${query}`, signal);
}

async function loadSolo(source: SoloSource, signal: AbortSignal) {
  let challenge: Challenge | undefined;
  let phrase: SoloPhrase;
  switch (source.mode) {
    case "challenge":
      challenge = await fetcher<Challenge>(`/api/ghosts/challenge?id=${source.ghostId}`, signal);
      phrase = challenge.phrase;
      break;
    case "practice":
      phrase = source.phrase ?? (await loadPractice(signal, source.exclude)).phrase;
      break;
    case "random":
      phrase = await fetcher<SoloPhrase>(`/api/phrases/random?difficulty=${source.difficulty}`, signal);
      break;
  }
  const { ghost: personal } = await fetcher<{ ghost: Ghost | null }>(
    `/api/ghosts/pb?phrase=${encodeURIComponent(phrase.id)}`, signal,
  );
  const ghost = challenge?.ghost ?? personal;
  return { phrase, ghost, times: times(ghost), username: challenge?.username, personalId: personal?.id };
}

function useSoloLoad<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void load(signal).then(
      value => { if (!signal.aborted) setData(value); },
      err => { if (!signal.aborted) setError(err); },
    );
    return () => controller.abort();
  }, [load, attempt]);

  function retry() {
    setError(undefined);
    setAttempt(n => n + 1);
  }
  return { data, error, retry };
}

export function useSoloPhrase(source: SoloSource) {
  const load = useCallback((signal: AbortSignal) => loadSolo(source, signal), [source]);
  return useSoloLoad(load);
}

export function usePractice() {
  return useSoloLoad(loadPractice);
}
