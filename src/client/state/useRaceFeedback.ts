import { useCallback, useEffect, useRef, useState } from "react";
import type { TypingState } from "../../shared/typing-rules";
import { feel, sacudir } from "../engine/feel";

export function useRaceFeedback(initial: TypingState) {
  const previous = useRef(initial);
  const [typing, setTyping] = useState(initial);
  const [hit, setHit] = useState<boolean | null>(null);
  const [flash, setFlash] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const update = useCallback((state: TypingState, official = false) => {
    const prev = previous.current;
    previous.current = state;
    setTyping(state);
    if (official) {
      clearTimeout(timer.current);
      setHit(null);
      setFlash(false);
      return;
    }
    if (state.index > prev.index) {
      feel.tecla();
      setHit(true);
    } else if (state.errors > prev.errors) {
      feel.fallo();
      setHit(false);
    }
    if (state.state === "nitro" && prev.state !== "nitro") feel.nitro();
    if (state.state === "tripped" && prev.state !== "tripped") feel.tropiezo();
    if (state.outcome === "finished") {
      feel.meta();
      sacudir();
      setFlash(true);
      timer.current = setTimeout(() => setFlash(false), 450);
    }
  }, []);

  return { typing, flash, hit, update };
}
