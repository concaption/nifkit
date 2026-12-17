// Undo and redo: transactions of inverse patches (plan 2.7). Documents are immutable plain JSON; a patch replaces the
// value at a path (structural sharing: only the objects on the path are copied). `undefined` as a value removes an
// object key. Arrays are patched by index or replaced whole (insert/delete/reorder replace the parent array).
import type { Patch, Txn } from "../../commands/registry";

export type Path = (string | number)[];

export function getIn(obj: unknown, path: Path): unknown {
  let o = obj as Record<string | number, unknown> | undefined;
  for (const k of path) {
    if (o == null || typeof o !== "object") return undefined;
    o = o[k] as Record<string | number, unknown> | undefined;
  }
  return o;
}

export function setIn<T>(obj: T, path: Path, value: unknown): T {
  if (!path.length) return value as T;
  const [k, ...rest] = path;
  const src = (obj ?? (typeof k === "number" ? [] : {})) as Record<string | number, unknown>;
  const child = setIn(src[k], rest, value);
  if (Array.isArray(src)) {
    const copy = src.slice();
    copy[k as number] = child;
    return copy as T;
  }
  const copy = { ...src };
  if (child === undefined && rest.length === 0) delete copy[k];
  else copy[k] = child;
  return copy as T;
}

/** Build a transaction from a list of (path, new value) edits applied in order. Unchanged edits are dropped. */
export function makeTxn<T>(doc: T, label: string, edits: { path: Path; value: unknown }[]): { txn: Txn; doc: T } {
  const patches: Patch[] = [];
  let d = doc;
  for (const e of edits) {
    const before = getIn(d, e.path);
    if (Object.is(before, e.value) || (before !== undefined && e.value !== undefined && JSON.stringify(before) === JSON.stringify(e.value))) continue;
    patches.push({ path: e.path, before, after: e.value });
    d = setIn(d, e.path, e.value);
  }
  return { txn: { label, patches }, doc: d };
}

export function applyTxn<T>(doc: T, txn: Txn): T {
  let d = doc;
  for (const p of txn.patches) d = setIn(d, p.path, p.after);
  return d;
}

export function revertTxn<T>(doc: T, txn: Txn): T {
  let d = doc;
  for (let i = txn.patches.length - 1; i >= 0; i--) d = setIn(d, txn.patches[i].path, txn.patches[i].before);
  return d;
}

/** Rough size of a transaction in bytes (for the history budget). */
export function txnBytes(txn: Txn): number {
  let n = 64;
  for (const p of txn.patches) {
    n += 32 + JSON.stringify(p.path).length;
    try {
      n += (JSON.stringify(p.before)?.length ?? 0) + (JSON.stringify(p.after)?.length ?? 0);
    } catch {
      n += 1024;
    }
  }
  return n;
}

export type HistoryLimits = { entries: number; bytes: number };
export const DEFAULT_LIMITS: HistoryLimits = { entries: 300, bytes: 64 * 1024 * 1024 };

/** Linear undo/redo stack. Pushing after an undo drops the redo branch. */
export class History {
  private past: { txn: Txn; bytes: number }[] = [];
  private future: { txn: Txn; bytes: number }[] = [];
  private bytes = 0;
  constructor(private limits: HistoryLimits = DEFAULT_LIMITS) {}

  push(txn: Txn) {
    if (!txn.patches.length) return;
    const b = txnBytes(txn);
    this.past.push({ txn, bytes: b });
    this.bytes += b;
    this.future = [];
    while (this.past.length > this.limits.entries || (this.bytes > this.limits.bytes && this.past.length > 1)) this.bytes -= this.past.shift()!.bytes;
  }
  /** Returns the transaction to revert, or null. */
  undo(): Txn | null {
    const e = this.past.pop();
    if (!e) return null;
    this.bytes -= e.bytes;
    this.future.push(e);
    return e.txn;
  }
  /** Returns the transaction to re-apply, or null. */
  redo(): Txn | null {
    const e = this.future.pop();
    if (!e) return null;
    this.past.push(e);
    this.bytes += e.bytes;
    return e.txn;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  get undoLabel() {
    return this.past.at(-1)?.txn.label ?? "";
  }
  get redoLabel() {
    return this.future.at(-1)?.txn.label ?? "";
  }
  clear() {
    this.past = [];
    this.future = [];
    this.bytes = 0;
  }
  get size() {
    return this.past.length;
  }
}

/** Collapse several transactions (a sketch session) into one. */
export function squash(label: string, txns: Txn[]): Txn {
  return { label, patches: txns.flatMap((t) => t.patches) };
}
