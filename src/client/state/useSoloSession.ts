import { useLayoutEffect, useRef, useState } from "react";
import { encodeGhost } from "../../shared/ghost";
import { secretUlid } from "../../shared/ids";
import { charsOf, type TypingState } from "../../shared/typing-rules";
import { InputRouter } from "../engine/InputRouter";
import { TypingEngine } from "../engine/TypingEngine";
import { encodeBase64, post } from "../lib/api";
import { thisDevice } from "../lib/device";

interface Result {
  wpm: number;
  accuracy: number;
  ghostId: string | null;
}

export function useSoloSession(phrase?: { id: string; text: string }) {
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const request = useRef<AbortController | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [durationMs, setDurationMs] = useState<number>();
  const [typing, setTyping] = useState<TypingState>();
  const [result, setResult] = useState<Result>();
  const [failure, setFailure] = useState<{ error: Error; retry: () => void }>();

  useLayoutEffect(() => () => {
    stop.current?.();
    request.current?.abort();
  }, []);

  async function save(body: object) {
    setFailure(undefined);
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    try {
      const value = await post<Result>("/api/solo/result", body, controller.signal);
      if (!controller.signal.aborted) setResult(value);
    } catch (error) {
      if (!controller.signal.aborted) setFailure({ error: error as Error, retry: () => void save(body) });
    }
  }

  function begin() {
    if (!phrase || !input.current || stop.current || request.current) return;
    const startedAt = performance.now();
    const charTimes: number[] = [];
    const errorLog: [number, number][] = [];
    const router = new InputRouter({
      getHiddenInput: () => input.current,
      isRaceRunning: () => true,
    });
    const engine = new TypingEngine({
      config: { text: phrase.text, mode: "normal", lives: 0 },
      now: () => performance.now() - startedAt,
      canType: () => router.getMode() === "typing",
      onState(state, at) {
        if (stop.current !== finish) return;
        setTyping(state);
        if (state.index > charTimes.length) charTimes.push(at);
        if (state.errors > errorLog.length) errorLog.push([state.index, at]);
        if (!state.done) return;
        finish();
        setStart(null);
        setDurationMs(at);
        void save({
          attemptId: secretUlid(),
          device: thisDevice(),
          phraseId: phrase.id, charsTyped: state.index, charsTotal: charsOf(phrase.text).length,
          errors: state.errors, durationMs: at,
          ghost: encodeBase64(encodeGhost({ charTimes, errors: errorLog, durationMs: at })),
        });
      },
    });
    function finish() {
      engine.detach();
      router.detach();
      stop.current = null;
    }
    stop.current = finish;
    engine.attach(input.current);
    router.attach();
    router.setMode("typing");
    setStart(startedAt);
    setTyping(engine.getState());
  }

  return { input, begin, start, durationMs, typing, result, failure };
}
