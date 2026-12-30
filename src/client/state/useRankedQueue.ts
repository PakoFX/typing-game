import { useCallback, useEffect, useRef, useState } from "react";
import type { QueueStatus } from "../../shared/protocol";
import { fetcher, post } from "../lib/api";

export function useRankedQueue(onMatched: (room: string) => void) {
  const active = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [waiting, setWaiting] = useState<number | null>(null);
  /** Instante de performance.now() desde el que bastan 2 jugadores. */
  const [pairAt, setPairAt] = useState<number | null>(null);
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
    setPairAt(null);
    setError(undefined);

    async function poll(first: boolean) {
      try {
        const response = first
          ? await post<QueueStatus>("/api/ranked/queue", {}, signal)
          : await fetcher<QueueStatus>("/api/ranked/status", signal);
        if (signal.aborted) return;
        if (response.roomCode) {
          active.current = null;
          onMatched(response.roomCode);
          return;
        }
        setError(undefined);
        setWaiting(response.waiting || 1);
        const next = response.pairInMs === null ? null : performance.now() + response.pairInMs;
        // Lo que tarda la red no debe mover el contador a cada consulta.
        setPairAt(old => old !== null && next !== null && Math.abs(old - next) < 1000 ? old : next);
        // «idle»: la cola nos soltó mientras la pestaña estuvo dormida. Se vuelve a entrar.
        const rejoin = response.status === "idle";
        timer.current = setTimeout(() => void poll(rejoin), rejoin ? 0 : 2000);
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

  return { join, leave, waiting, pairAt, error, leaving, leaveFailed, cancel };
}
