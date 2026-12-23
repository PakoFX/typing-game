import type { OfficialTyping } from "../../shared/protocol";
import {
  KEY_BACKSPACE, KEY_WRONG, applyEvent, charsOf, initialState,
  type TypingConfig, type TypingState,
} from "../../shared/typing-rules";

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
  private discardComposition = false;
  private echo: string | null = null;
  private echoTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly chars: readonly string[];

  constructor(private opts: TypingEngineOptions) {
    this.chars = charsOf(opts.config.text);
    this.state = opts.official?.typing ?? initialState(opts.config);
    this.epoch = opts.official?.epoch ?? 0;
  }

  attach(input: HTMLInputElement) {
    this.detach();
    this.input = input;
    input.addEventListener("beforeinput", this.beforeInput);
    input.addEventListener("input", this.onInput);
    input.addEventListener("keydown", this.clearEcho);
    input.addEventListener("compositionstart", this.startComposition);
    input.addEventListener("compositionend", this.endComposition);
    if (this.opts.onFrame) this.flushTimer = setInterval(() => this.flush(), 80);
  }

  detach() {
    if (!this.input) return;
    this.input.removeEventListener("beforeinput", this.beforeInput);
    this.input.removeEventListener("input", this.onInput);
    this.input.removeEventListener("keydown", this.clearEcho);
    this.input.removeEventListener("compositionstart", this.startComposition);
    this.input.removeEventListener("compositionend", this.endComposition);
    if (this.flushTimer !== null) clearInterval(this.flushTimer);
    this.flushTimer = null;
    this.clearEcho();
    this.composing = false;
    this.discardComposition = false;
    this.pending = [];
    this.input.value = "";
    this.input = null;
  }

  getState() {
    return this.state;
  }

  correct({ epoch, typing }: OfficialTyping) {
    if (this.composing) this.discardComposition = true;
    this.state = typing;
    this.epoch = epoch;
    this.sequence = 0;
    this.pending = [];
    // El primer dt de cada época se mide desde la salida, incluso al reconectar.
    this.lastEventAt = 0;
    this.opts.onState(typing, this.opts.now(), true);
  }

  private beforeInput = (event: Event) => {
    const e = event as InputEvent;
    if (this.composing || e.isComposing) return;
    if (e.inputType === "deleteContentBackward") {
      e.preventDefault();
      if (this.opts.canType(this.epoch) && !this.state.done) this.push(KEY_BACKSPACE);
    }
  };

  private clearEcho = () => {
    if (this.echoTimer !== null) clearTimeout(this.echoTimer);
    this.echoTimer = null;
    this.echo = null;
  };

  private startComposition = () => {
    this.clearEcho();
    this.composing = true;
    this.discardComposition = !this.opts.canType(this.epoch) || this.state.done;
  };

  private endComposition = (event: Event) => {
    this.composing = false;
    const text = (event as CompositionEvent).data.normalize("NFC");
    if (this.input) this.input.value = "";
    if (!text) {
      this.discardComposition = false;
      return;
    }
    // Algunos IME emiten un input final idéntico después de compositionend.
    this.echo = text;
    this.echoTimer = setTimeout(this.clearEcho, 0);
    if (!this.discardComposition) this.commitText(text);
    this.discardComposition = false;
  };

  private onInput = (event: Event) => {
    const e = event as InputEvent;
    if (!this.input || this.composing || e.isComposing) return;
    const text = (e.data ?? this.input.value).normalize("NFC");
    this.input.value = "";
    const duplicate = text === this.echo;
    this.clearEcho();
    if (duplicate || (e.inputType && !["insertText", "insertCompositionText",
      "insertFromComposition", "insertReplacementText"].includes(e.inputType))) return;
    this.commitText(text);
  };

  private commitText(text: string) {
    for (const ch of text) {
      if (!this.input || this.state.done || !this.opts.canType(this.epoch)) break;
      this.push(ch === this.chars[this.state.index] ? ch.codePointAt(0)! : KEY_WRONG);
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
