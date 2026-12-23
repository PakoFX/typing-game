import { memo, useMemo } from "react";
import { charsOf, type RunState } from "../../shared/typing-rules";

export interface Marker {
  slot: number;
  index: number;
  color: string;
}

interface Word {
  start: number;
  chars: string[];
}

function wordsOf(text: string) {
  const words: Word[] = [];
  let word: Word = { start: 0, chars: [] };
  charsOf(text).forEach((ch, i) => {
    word.chars.push(ch);
    if (ch === " ") {
      words.push(word);
      word = { start: i + 1, chars: [] };
    }
  });
  if (word.chars.length) words.push(word);
  return words;
}

function sameMarkers(a: Marker[], b: Marker[]) {
  return a.length === b.length && a.every((m, i) =>
    m.slot === b[i]!.slot && m.index === b[i]!.index && m.color === b[i]!.color);
}

interface WordProps {
  word: Word;
  cursor: number;
  hit: boolean | null;
  markers: Marker[];
}

const PhraseWord = memo(function PhraseWord({ word, cursor, hit, markers }: WordProps) {
  return (
    <span className="word">
      {word.chars.map((ch, i) => {
        const here = markers.filter(m => m.index === word.start + i);
        const current = i === cursor;
        return (
          <span key={i} aria-current={current ? "step" : undefined}
            className={[
              "ch", i < cursor ? "ch-done" : current ? "ch-current" : "",
              hit && i === cursor - 1 ? "ch-hit" : "",
              hit === false && current ? "ch-miss" : "",
            ].filter(Boolean).join(" ")}>
            {ch}
            {here.length > 0 && (
              <span className="ch-marks" aria-hidden="true">
                {here.map(m => <i key={m.slot} className="ch-dot" style={{ background: m.color }} />)}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}, (a, b) => a.word === b.word && a.cursor === b.cursor && a.hit === b.hit && sameMarkers(a.markers, b.markers));

const empty: Marker[] = [];

interface PhraseProps {
  text: string;
  index: number;
  state?: RunState;
  markers?: Marker[];
  hit?: boolean | null;
  onFocusInput: () => void;
}

export const Phrase = memo(function Phrase({
  text, index, state, markers = empty, hit = null, onFocusInput,
}: PhraseProps) {
  const words = useMemo(() => wordsOf(text), [text]);
  const byWord = useMemo(() => words.map(w => markers.filter(m =>
    m.index >= w.start && m.index < w.start + w.chars.length)), [words, markers]);

  return (
    <div id="phrase" className={`phrase phrase-${state ?? "normal"}`} onClick={onFocusInput}>
      {words.map((word, i) => {
        const offset = index - word.start;
        const length = word.chars.length;
        return <PhraseWord key={word.start} word={word}
          cursor={Math.max(-1, Math.min(length, offset))}
          hit={offset >= 0 && offset <= length ? hit : null} markers={byWord[i]!} />;
      })}
    </div>
  );
}, (a, b) =>
  a.index === b.index && a.text === b.text && a.hit === b.hit && a.state === b.state &&
  a.onFocusInput === b.onFocusInput && sameMarkers(a.markers ?? empty, b.markers ?? empty));
