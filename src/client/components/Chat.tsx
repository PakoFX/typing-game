import { memo, useEffect, useRef, useState } from "react";
import type { ChatLine } from "../state/roomReducer";
import { HorseIcon } from "./icons";

interface ChatProps {
  lines: ChatLine[];
  /** Sin esto el chat es de solo lectura. */
  onSend?: (text: string) => void;
  active: boolean;
  onFocus?: () => void;
  onLeave?: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  hint?: string;
}

export const Chat = memo(function Chat({ lines, onSend, active, onFocus, onLeave, inputRef, hint }: ChatProps) {
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // Solo se auto-desplaza si ya estaba abajo: si el jugador subió a leer,
    // un mensaje nuevo no debe arrancarle la vista.
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    if (atBottom) el.scrollTop = el.scrollHeight;
  }, [lines]);

  function submit() {
    const text = draft.trim();
    if (text) onSend?.(text);
    setDraft("");
  }

  return (
    <div className={`chat${active ? " chat-active" : ""}`}>
      <div className="chat-lines" ref={scroller} role="log" aria-live="polite">
        {lines.length === 0 && <p className="chat-empty">Nadie ha dicho nada todavía.</p>}
        {lines.map((line) => (
          <p key={line.id} className="chat-line">
            <span className="chat-author" style={{ color: line.color }}>
              <HorseIcon color={line.color} size={14} />
              {/* React pinta esto como nodo de texto: el HTML no se interpreta.
                  El servidor además ya lo ha saneado. Dos capas independientes. */}
              {line.nickname}
            </span>
            <span className="chat-text">{line.text}</span>
          </p>
        ))}
      </div>

      {onSend && <input
        ref={inputRef}
        onFocus={onFocus}
        aria-label="Mensaje de chat"
        className="chat-input"
        value={draft}
        maxLength={200}
        placeholder={hint ?? "Escribe un mensaje…"}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
            onLeave?.();
          } else if (e.key === "Escape" && onLeave) {
            e.preventDefault();
            onLeave();
          }
        }}
      />}
    </div>
  );
});
