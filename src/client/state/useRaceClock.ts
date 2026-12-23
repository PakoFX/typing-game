import { useCallback, useEffect, useRef, useState } from "react";
import { feel } from "../engine/feel";

export function useRaceClock(startAt: number, serverNow: () => number, limit: number) {
  // Los pong posteriores no deben alterar los intervalos entre pulsaciones.
  const [start] = useState(() => performance.now() + (startAt - serverNow()));
  const elapsed = useCallback(() => performance.now() - start, [start]);
  const [second, setSecond] = useState(() => Math.floor(elapsed() / 1000));
  const previous = useRef<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function next() {
      const ms = elapsed();
      const current = Math.floor(ms / 1000);
      if (current !== previous.current) {
        if (current < 0 && current >= -3) feel.cajon();
        if (current >= 0 && previous.current !== null && previous.current < 0) feel.salida();
        previous.current = current;
        setSecond(current);
      }
      if (current < limit) timer = setTimeout(next, Math.ceil((current + 1) * 1000 - ms));
    }
    next();
    return () => clearTimeout(timer);
  }, [elapsed, limit]);

  return {
    elapsed, running: second >= 0,
    countdown: second < 0 ? -second : null,
    remaining: limit && second >= 0 ? Math.max(0, limit - second) : null,
  };
}
