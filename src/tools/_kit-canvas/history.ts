// Command-pattern undo/redo for canvas documents whose state is too big to snapshot whole (pixel layers, frames).
// Each entry knows how to undo and redo itself and roughly how many bytes it holds; the oldest entries are dropped
// past a byte budget as well as a count limit. Framework free: a tool wraps it in React state for the buttons.

export type Command = {
  undo: () => void;
  redo: () => void;
  /** Approximate memory held (pixel patches), for the budget. */
  bytes?: number;
  /** Optional label ("Brush", "Delete frame"). */
  label?: string;
};

export class History {
  private past: Command[] = [];
  private future: Command[] = [];
  private held = 0;
  constructor(
    private limit = 200,
    private budget = 256 * 1024 * 1024,
    private onChange?: () => void,
  ) {}

  /** Record a command that has already been applied. */
  push(cmd: Command) {
    this.past.push(cmd);
    this.held += cmd.bytes ?? 0;
    for (const f of this.future) this.held -= f.bytes ?? 0;
    this.future = [];
    while (this.past.length > 1 && (this.past.length > this.limit || this.held > this.budget)) this.held -= this.past.shift()!.bytes ?? 0;
    this.onChange?.();
  }

  undo() {
    const c = this.past.pop();
    if (!c) return;
    c.undo();
    this.future.unshift(c);
    this.onChange?.();
  }

  redo() {
    const c = this.future.shift();
    if (!c) return;
    c.redo();
    this.past.push(c);
    this.onChange?.();
  }

  clear() {
    this.past = [];
    this.future = [];
    this.held = 0;
    this.onChange?.();
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  get size() {
    return this.past.length;
  }
  get bytes() {
    return this.held;
  }
}
