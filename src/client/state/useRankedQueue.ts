import { useCallback, useEffect, useRef, useState } from "react";
import { fetcher, post } from "../lib/api";

interface Match {
  roomCode?: string;
  waiting?: number;
}

export function useRankedQueue(onMatched: (room: string) => void) {
  const active = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [waiting, setWaiting] = useState<number | null>(null);
  const [error, setError] = useState<Error>();
  const [leaving, setLeaving] = useState(false);
  const [leaveFailed, setLeaveFailed] = useState(false);

  const cancel = useCallback(() => {
    if (!active.current) return;
    active.current.abort();
    active.current = null;
    clearTimeout(timer.current);
    return post("/api/ranked/leave");
  }, []);

  useEffect(() => () => { void cancel()?.catch(() => {}); }, [cancel]);

  async function leave() {
    setLeaving(true);
    setError(undefined);
    try {
      await (cancel() ?? post("/api/ranked/leave"));
      setLeaveFailed(false);
      setWaiting(null);
    } catch (err) {
      setError(err as Error);
      setLeaveFailed(true);
    } finally {
      setLeaving(false);
    }
  }

  function join() {
    if (active.current || leaving) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setWaiting(1);
    setError(undefined);

    async function poll(first: boolean) {
      try {
        let response: Match;
        if (first) {
          response = await post<Match>("/api/ranked/queue", {}, signal);
        } else {
          const status = await fetcher<{ matched: string | null; waiting: number }>(
            "/api/ranked/status", signal,
          );
          response = { roomCode: status.matched ?? undefined, waiting: status.waiting };
        }
        if (signal.aborted) return;
        if (response.roomCode) {
          active.current = null;
          onMatched(response.roomCode);
          return;
        }
        setError(undefined);
        setWaiting(response.waiting ?? 1);
        timer.current = setTimeout(() => void poll(false), 2000);
      } catch (err) {
        if (signal.aborted) return;
        setError(err as Error);
        if (first) {
          active.current = null;
          setWaiting(null);
        } else {
          timer.current = setTimeout(() => void poll(false), 2000);
        }
      }
    }
    void poll(true);
  }

  return { join, leave, waiting, error, leaving, leaveFailed, cancel };
}
