import { useEffect, useRef } from "react";
import { ghostCharAt } from "../../shared/ghost";

export function horsePosition(progress: number) {
  return `calc(${progress * 100}% - ${progress * 34}px)`;
}

export function useGhostPlayback(start: number | null, times: number[] | null, length: number) {
  const ghost = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (start === null || !times || !length) return;
    let frame = 0;
    function step() {
      if (!ghost.current || !times || start === null) return;
      const p = Math.min(1, ghostCharAt(times, performance.now() - start) / length);
      ghost.current.style.left = horsePosition(p);
      if (p < 1) frame = requestAnimationFrame(step);
    }
    step();
    return () => cancelAnimationFrame(frame);
  }, [start, times, length]);
  return ghost;
}
