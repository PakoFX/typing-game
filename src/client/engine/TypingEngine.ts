import type { OfficialTyping } from "../../shared/protocol";
import {
  KEY_BACKSPACE, KEY_WRONG, applyEvent, charsOf, initialState,
  type TypingConfig, type TypingState,
} from "../../shared/typing-rules";

const DEAD_KEYS = new Set(["´", "`", "¨", "^", "~", "ˆ", "˜", "'", '"']);
const NOT_TYPED = /^(insertFrom(Paste|Drop|Yank)|history)/;
/** Acentos sueltos: solo salen de una tecla muerta, nunca son la letra buscada. */
const LOOSE_ACCENTS = new Set(["´", "`", "¨", "ˆ", "˜"]);

/** La diéresis no se exige: cuesta encontrarla y cada teclado la pone distinto. */
const matches = (typed: string, expected: string | undefined) =>
  typed === expected || (expected === "ü" && typed === "u") || (expected === "Ü" && typed === "U");

/** La letra sin acento vale si el acento se pulsó antes por separado. */
const completes = (typed: string, expected: string | undefined) => {
  const [base, mark] = expected?.normalize("NFD") ?? "";
  return mark !== undefined && base === typed;
};

export interface KeyFrame {
  epoch: number;
  n: number;
  ev: number[];
}

export interface TypingEngineOptions {
  config: TypingConfig;
  official?: OfficialTyping;
  now: () => number;
  onState: (state: TypingState, at: number, official?: boolean) => void;
  onFrame?: (frame: KeyFrame) => void;
  canType: (epoch: number) => boolean;
}

export class TypingEngine {
  private input: HTMLInputElement | null = null;
  private state: TypingState;
  private epoch: number;
  private sequence = 0;
  private pending: number[] = [];
  private lastEventAt = 0;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private composing = false;
  /** Lo que ya se contó del campo. El campo no se vacía durante la carrera. */
  private seen: readonly string[] = [];
  private wordRemoved = false;
  private composedFrom = 0;
  /** Se pulsó un acento y falta su letra. */
  private accent = false;
  private readonly chars: readonly string[];

  constructor(private opts: TypingEngineOptions) {
    this.chars = charsOf(opts.config.text);
    this.state = opts.official?.typing ?? initialState(opts.config);
    this.epoch = opts.official?.epoch ?? 0;
  }

  attach(input: HTMLInputElement) {
    this.detach();
    this.input = input;
    this.adopt();
    input.addEventListener("input", this.onInput);
    input.addEventListener("keydown", this.onKeyDown);
    input.addEventListener("compositionstart", this.startComposition);
    input.addEventListener("compositionend", this.endComposition);
    if (this.opts.onFrame) this.flushTimer = setInterval(() => this.flush(), 80);
  }

  detach() {
    if (!this.input) return;
    this.input.removeEventListener("input", this.onInput);
    this.input.removeEventListener("keydown", this.onKeyDown);
    this.input.removeEventListener("compositionstart", this.startComposition);
    this.input.removeEventListener("compositionend", this.endComposition);
    if (this.flushTimer !== null) clearInterval(this.flushTimer);
    this.flushTimer = null;
    this.composing = false;
    this.accent = false;
    this.pending = [];
    this.input.value = "";
    this.input = null;
  }

  getState() {
    return this.state;
  }

  correct({ epoch, typing }: OfficialTyping) {
    this.adopt();
    this.state = typing;
    this.epoch = epoch;
    this.sequence = 0;
    this.pending = [];
    // El primer dt de cada época se mide desde la salida, incluso al reconectar.
    this.lastEventAt = 0;
    this.opts.onState(typing, this.opts.now(), true);
  }

  private read() {
    return Array.from(this.input?.value.normalize("NFC") ?? "");
  }

  private adopt() {
    this.seen = this.read();
    this.wordRemoved = false;
  }

  private onKeyDown = (event: Event) => {
    if ((event as KeyboardEvent).key === "Dead") this.accent = true;
  };

  private startComposition = () => {
    this.composing = true;
    this.composedFrom = this.seen.length;
  };

  private endComposition = () => {
    this.composing = false;
    this.onInput();
  };

  /**
   * Cuenta la diferencia entre lo visto y lo que hay en el campo. No se usa
   * `event.data` ni se vacía el campo: los teclados de Android guardan su propia
   * copia de la palabra y, si la página la cambia, pierden letras.
   */
  private onInput = (event?: Event) => {
    if (!this.input) return;
    // Pegar, soltar, deshacer y rehacer no son teclear.
    if (NOT_TYPED.test((event as InputEvent | undefined)?.inputType ?? "")) return this.adopt();
    const prev = this.seen;
    const next = this.read();
    let start = 0;
    while (start < prev.length && prev[start] === next[start]) start++;
    let end = 0;
    while (end < prev.length - start && end < next.length - start
      && prev[prev.length - 1 - end] === next[next.length - 1 - end]) end++;
    const removed = prev.length - start - end;
    const added = next.slice(start, next.length - end);
    if (!removed && !added.length) return;
    // Tecla muerta a medias: se espera a la letra con su acento.
    if (this.composing && prev.length === this.composedFrom && !removed
      && added.length === 1 && DEAD_KEYS.has(added[0]!)) {
      this.accent = true;
      return;
    }

    this.seen = next;
    // Hay teclados que corrigen en dos pasos: borran la palabra y la reescriben.
    const rewritten = removed > 0 || (this.wordRemoved && added.length > 1);
    this.wordRemoved = removed > 0 && !added.length;
    if (added.length) this.commit(rewritten ? this.newInRewrite(next.slice(start)) : added);
    else if (this.opts.canType(this.epoch) && !this.state.done) this.push(KEY_BACKSPACE);
  };

  /** De una palabra reescrita solo cuenta el final que faltaba por teclear. */
  private newInRewrite(added: string[]) {
    for (let size = added.length; size > 0; size--) {
      const tail = added.slice(-size);
      if (tail.every((ch, i) => matches(ch, this.chars[this.state.index + i]))) return tail;
    }
    return [];
  }

  private commit(text: readonly string[]) {
    for (const ch of text) {
      if (!this.input || this.state.done || !this.opts.canType(this.epoch)) break;
      const expected = this.chars[this.state.index];
      // Se manda la letra de la frase: el servidor exige que coincida.
      if (LOOSE_ACCENTS.has(ch) && ch !== expected) {
        this.accent = true;
        continue;
      }
      const right = matches(ch, expected) || (this.accent && completes(ch, expected));
      this.accent = false;
      this.push(right ? expected!.codePointAt(0)! : KEY_WRONG);
    }
  }

  private push(code: number) {
    const at = Math.max(this.lastEventAt, Math.round(this.opts.now()));
    if (this.opts.onFrame) this.pending.push(at - this.lastEventAt, code);
    this.lastEventAt = at;
    this.state = applyEvent(this.opts.config, this.state, { at, code });
    this.opts.onState(this.state, at);
    if (this.state.done || this.pending.length >= 256) this.flush();
  }

  private flush() {
    if (!this.pending.length) return;
    const ev = this.pending;
    this.pending = [];
    this.opts.onFrame?.({ epoch: this.epoch, n: ++this.sequence, ev });
  }
}
