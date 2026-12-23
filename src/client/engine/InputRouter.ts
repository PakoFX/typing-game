export type InputMode = "typing" | "chat" | "idle";

interface InputRouterOptions {
  getHiddenInput: () => HTMLElement | null;
  getChatInput?: () => HTMLElement | null;
  onModeChange?: (mode: InputMode) => void;
  isRaceRunning: () => boolean;
}

export class InputRouter {
  private mode: InputMode = "idle";

  constructor(private opts: InputRouterOptions) {}

  attach() {
    document.addEventListener("keydown", this.onKeyDown, true);
  }

  detach() {
    document.removeEventListener("keydown", this.onKeyDown, true);
  }

  getMode() {
    return this.mode;
  }

  setMode(mode: InputMode) {
    if (mode === "chat" && !this.opts.getChatInput?.()) return;
    if (this.mode !== mode) {
      this.mode = mode;
      this.opts.onModeChange?.(mode);
    }
    if (mode === "chat") this.opts.getChatInput?.()?.focus();
    if (mode === "typing" && this.opts.isRaceRunning()) {
      this.opts.getHiddenInput()?.focus({ preventScroll: true });
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229 || !this.opts.isRaceRunning()) return;
    if (this.mode !== "typing" || e.ctrlKey || e.altKey || e.metaKey) return;
    const hidden = this.opts.getHiddenInput();
    if (document.activeElement !== hidden && document.activeElement !== document.body) return;
    if (e.key === "Tab" && !e.shiftKey && this.opts.getChatInput?.()) {
      e.preventDefault();
      this.setMode("chat");
    } else if (e.key.length === 1 || e.key === "Dead" || e.key === "Backspace") {
      if (document.activeElement !== hidden) hidden?.focus();
    }
  };
}
