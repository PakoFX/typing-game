import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { OfficialTyping, RoundView } from "../../shared/protocol";
import { InputRouter, type InputMode } from "../engine/InputRouter";
import { TypingEngine } from "../engine/TypingEngine";
import { useRaceFeedback } from "./useRaceFeedback";
import type { RoomModel } from "./useRoomConnection";

export function useRaceInput(
  { send, canType, settings }: RoomModel, round: RoundView, official: OfficialTyping,
  running: boolean, elapsed: () => number,
) {
  const hiddenRef = useRef<HTMLInputElement>(null);
  const chatRef = useRef<HTMLInputElement>(null);
  const router = useRef<InputRouter | null>(null);
  const engine = useRef<TypingEngine | null>(null);
  const [mode, setMode] = useState<InputMode>("typing");
  const { typing, hit, flash, update } = useRaceFeedback(official.typing);
  const focusTyping = useCallback(() => router.current?.setMode("typing"), []);
  const focusChat = useCallback(() => router.current?.setMode("chat"), []);
  const sendChat = useCallback((text: string) => send({ t: "chat", text }), [send]);

  useLayoutEffect(() => {
    const input = hiddenRef.current!;
    const keyboard = new InputRouter({
      getHiddenInput: () => input,
      getChatInput: () => chatRef.current,
      onModeChange: setMode,
      isRaceRunning: () => running,
    });
    router.current = keyboard;
    keyboard.attach();
    if (document.activeElement === chatRef.current) keyboard.setMode("chat");
    else keyboard.setMode("typing");
    return () => keyboard.detach();
  }, [running]);

  useLayoutEffect(() => {
    if (!running) return;
    const instance = new TypingEngine({
      config: { text: round.text, lives: round.lives, mode: settings.mode },
      now: elapsed,
      canType: epoch => canType(epoch) && router.current?.getMode() === "typing",
      onFrame: frame => send({ t: "keys", ...frame }),
      onState: (state, _, adopted) => update(state, adopted),
    });
    engine.current = instance;
    instance.attach(hiddenRef.current!);
    return () => {
      engine.current = null;
      instance.detach();
    };
  }, [round, settings.mode, elapsed, send, canType, running, update]);

  useLayoutEffect(() => {
    engine.current?.correct(official);
  }, [official, round, settings.mode, running]);

  return { hiddenRef, chatRef, mode, typing, hit, flash, focusTyping, focusChat, sendChat };
}
