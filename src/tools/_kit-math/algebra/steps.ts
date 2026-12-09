// A worked step: a translated explanation (key + plain placeholders) and display math lines.
export type SignRow = { label: string; signs: ("+" | "-" | "0" | "u")[] };
export type SignTable = { points: string[]; intervals: string[]; rows: SignRow[] };

export type Step = {
  /** Message key; the UI looks up t["s_" + key]. */
  key: string;
  /** Plain-text placeholders for the message (numbers, short names). */
  vars?: Record<string, string>;
  /** Display-mode TeX lines shown under the message. */
  tex?: string[];
  /** Optional sign chart (inequalities). */
  table?: SignTable;
};

export class Steps {
  list: Step[] = [];
  constructor(public on = true) {}
  add(key: string, tex?: string | string[], vars?: Record<string, string>, table?: SignTable) {
    if (!this.on) return;
    this.list.push({ key, tex: tex === undefined ? undefined : Array.isArray(tex) ? tex : [tex], vars, table });
  }
}
