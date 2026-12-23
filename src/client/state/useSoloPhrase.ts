import { useEffect, useState } from "react";
import { decodeGhost } from "../../shared/ghost";
import { decodeBase64, fetcher } from "../lib/api";

interface Phrase {
  id: string;
  text: string;
}

interface Ghost {
  wpm: number;
  data: string;
}

function times(ghost: Ghost | null) {
  if (!ghost) return null;
  try {
    return decodeGhost(decodeBase64(ghost.data)).charTimes;
  } catch {
    return null;
  }
}

export function useSoloPhrase(difficulty: string) {
  const [data, setData] = useState<{ phrase: Phrase; ghost: Ghost | null; times: number[] | null }>();
  const [error, setError] = useState<Error>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const phrase = await fetcher<Phrase>(`/api/phrases/random?difficulty=${difficulty}`, signal);
      if (signal.aborted) return;
      const { ghost } = await fetcher<{ ghost: Ghost | null }>(
        `/api/ghosts/pb?phrase=${encodeURIComponent(phrase.id)}`, signal,
      );
      if (!signal.aborted) setData({ phrase, ghost, times: times(ghost) });
    }
    void load().catch(err => { if (!signal.aborted) setError(err); });
    return () => controller.abort();
  }, [difficulty]);
  return { data, error };
}
