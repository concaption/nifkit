// Workbook model + recalculation engine. Pure TypeScript (no DOM), unit-tested from node.
import { MAXC, MAXR, key, keyC, keyR, norm, overlaps, type Rect } from "./addr";
import { adjustFormula, normalizeFormula, parse, renameSheetRefs, shiftFormula, walk, type Node } from "./formula";
import { FN, VOLATILE, compare, evaluate, scalar, type Ctx } from "./functions";
import { formatValue, isDateFormat, parseTyped } from "./numfmt";
import { ERR, cleanStyle, isErr, sameStyle, type BookData, type Cell, type CellData, type Filter, type Scalar, type SheetData, type Style } from "./types";

export interface Sheet {
  id: number;
  name: string;
  cells: Map<number, Cell>;
  rows: number;
  cols: number;
  colW: Map<number, number>;
  rowH: Map<number, number>;
  merges: Rect[];
  freezeR: number;
  freezeC: number;
  filter: Filter | null;
  hidden: Set<number>;
}

type Props = Pick<Sheet, "colW" | "rowH" | "merges" | "freezeR" | "freezeC" | "filter" | "hidden" | "rows" | "cols">;
type Snap = { sheets: Sheet[]; nextId: number };
type Hist =
  | { t: "cells"; sid: number; items: [number, number, Cell | undefined, Cell | undefined][] }
  | { t: "props"; sid: number; before: Props; after: Props }
  | { t: "snap"; before: Snap; after: Snap }
  | { t: "multi"; items: Hist[] };

type RangeEntry = { sid: number; r1: number; c1: number; r2: number; c2: number; dep: number };
type DepRec = { single?: number; range?: RangeEntry; lists?: RangeEntry[][] };

const SHIFT = 2 ** 34;
export const gid = (sid: number, r: number, c: number) => sid * SHIFT + r * MAXC + c;
const gSid = (g: number) => Math.floor(g / SHIFT);
const gKey = (g: number) => g - gSid(g) * SHIFT;

export const DEFAULT_W = 100;
export const DEFAULT_H = 24;
const HISTORY_MAX = 200;

function cloneSheet(s: Sheet): Sheet {
  return { ...s, cells: new Map(s.cells), colW: new Map(s.colW), rowH: new Map(s.rowH), merges: s.merges.map((m) => ({ ...m })), filter: s.filter ? { ...s.filter, crit: { ...s.filter.crit } } : null, hidden: new Set(s.hidden) };
}

function propsOf(s: Sheet): Props {
  return { colW: new Map(s.colW), rowH: new Map(s.rowH), merges: s.merges.map((m) => ({ ...m })), freezeR: s.freezeR, freezeC: s.freezeC, filter: s.filter ? { ...s.filter, crit: { ...s.filter.crit } } : null, hidden: new Set(s.hidden), rows: s.rows, cols: s.cols };
}

function applyProps(s: Sheet, p: Props) {
  const q = propsOf({ ...s, ...p } as Sheet);
  Object.assign(s, q);
}

export function newSheet(id: number, name: string): Sheet {
  return { id, name, cells: new Map(), rows: 1000, cols: 26, colW: new Map(), rowH: new Map(), merges: [], freezeR: 0, freezeC: 0, filter: null, hidden: new Set() };
}

/** Text for editing a cell: "=formula", or the value written so it parses back the same. */
export function editText(cell: Cell | undefined): string {
  if (!cell) return "";
  if (cell.f !== undefined) return "=" + cell.f;
  const v = cell.v;
  if (v === null || v === undefined) return "";
  if (isErr(v)) return v.e;
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") {
    const nf = cell.s?.nf;
    if (nf && isDateFormat(nf)) {
      const hasTime = /[hs]/i.test(nf);
      const hasDate = /[yd]/i.test(nf) || /m{3,}/i.test(nf);
      if (hasDate) return formatValue(v, hasTime ? "yyyy-mm-dd hh:mm:ss" : "yyyy-mm-dd").text;
      return formatValue(v, "h:mm:ss").text;
    }
    if (nf && /%/.test(nf)) return String(+(v * 100).toPrecision(15)) + "%";
    return String(+v.toPrecision(15));
  }
  if (cell.s?.nf === "@") return v;
  // Text that would read back as a number or formula gets the ' prefix.
  if (v.startsWith("=") || v.startsWith("'") || parseTyped(v)) return "'" + v;
  return v;
}

/** Turn typed text into a cell, keeping `prev`'s formatting (and adding a format the text implies). */
export function cellFromInput(text: string, prev?: Cell): Cell | undefined {
  const s = prev?.s;
  if (text === "") return s ? { s } : undefined;
  if (s?.nf === "@") return { v: text, s };
  if (text.startsWith("=") && text.length > 1) return { f: normalizeFormula(text.slice(1)), s };
  if (text.startsWith("'")) return { v: text.slice(1), s };
  const p = parseTyped(text);
  if (p) {
    const keepNf = s?.nf && s.nf !== "General";
    const nf = keepNf ? s!.nf : p.nf;
    return { v: p.v, s: cleanStyle({ ...s, nf }) };
  }
  const er = /^#(DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|NULL!)$/i.exec(text);
  if (er) return { v: { e: text.toUpperCase() }, s };
  return { v: text, s };
}

export type Display = { text: string; color?: string; align: "left" | "center" | "right"; value: Scalar };

export class Book {
  sheets: Sheet[] = [];
  private byId = new Map<number, Sheet>();
  private nextId = 1;
  private vals = new Map<number, Scalar>();
  private recs = new Map<number, DepRec[]>();
  private single = new Map<number, Set<number>>();
  private rowIdx = new Map<number, Map<number, RangeEntry[]>>();
  private colIdx = new Map<number, Map<number, RangeEntry[]>>();
  private big = new Map<number, RangeEntry[]>();
  private volatile = new Set<number>();
  private unsupported = new Set<number>();
  private ast = new Map<string, Node | null>();
  undoStack: Hist[] = [];
  redoStack: Hist[] = [];
  private batching: Hist[] | null = null;
  private batchDepth = 0;
  private listeners = new Set<() => void>();
  /** Number of formula cells in a circular reference after the last recalculation. */
  circular = 0;
  private ctx: Ctx;

  constructor() {
    const self = this;
    this.ctx = {
      sid: 0,
      r: 0,
      c: 0,
      sheetId(name?: string) {
        if (name === undefined) return this.sid;
        const l = name.toLowerCase();
        const s = self.sheets.find((x) => x.name.toLowerCase() === l);
        return s ? s.id : null;
      },
      cell: (sid, r, c) => this.value(sid, r, c),
      extent: (sid) => {
        const s = this.byId.get(sid);
        return s ? { rows: s.rows, cols: s.cols } : { rows: 1, cols: 1 };
      },
    };
  }

  // ---------- events ----------
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    if (this.batchDepth) return;
    for (const l of this.listeners) l();
  }

  // ---------- access ----------
  sheet(sid: number) {
    return this.byId.get(sid)!;
  }
  get(sid: number, r: number, c: number): Cell | undefined {
    return this.byId.get(sid)?.cells.get(key(r, c));
  }
  value(sid: number, r: number, c: number): Scalar {
    const cell = this.byId.get(sid)?.cells.get(key(r, c));
    if (!cell) return null;
    if (cell.f !== undefined) {
      const g = gid(sid, r, c);
      const v = this.vals.get(g);
      if (v === undefined) {
        if (this.missing) this.missing.push(g);
        return null;
      }
      return v;
    }
    return cell.v ?? null;
  }
  display(sid: number, r: number, c: number): Display {
    const cell = this.byId.get(sid)?.cells.get(key(r, c));
    const v = cell ? (cell.f !== undefined ? (this.vals.get(gid(sid, r, c)) ?? null) : (cell.v ?? null)) : null;
    const f = formatValue(v, cell?.s?.nf);
    const align = cell?.s?.ha ?? (typeof v === "number" ? "right" : typeof v === "boolean" || isErr(v) ? "center" : "left");
    return { text: f.text, color: f.color, align, value: v };
  }
  isFormula(sid: number, r: number, c: number) {
    return this.byId.get(sid)?.cells.get(key(r, c))?.f !== undefined;
  }

  // ---------- loading ----------
  load(data: BookData) {
    this.sheets = [];
    this.byId.clear();
    this.nextId = 1;
    const names = new Set<string>();
    for (const sd of data.sheets.length ? data.sheets : [{ name: "Sheet1", cells: [], colW: [], rowH: [], merges: [], freezeR: 0, freezeC: 0 }]) {
      let name = sd.name || "Sheet";
      while (names.has(name.toLowerCase())) name += "_";
      names.add(name.toLowerCase());
      const s = newSheet(this.nextId++, name);
      let maxR = 0;
      let maxC = 0;
      for (const cd of sd.cells) {
        const [r, c, v, f, si, cv] = cd;
        const cell: Cell = {};
        if (f !== null && f !== undefined) cell.f = f;
        else if (v !== null && v !== undefined) cell.v = v;
        if (si >= 0 && data.styles[si]) cell.s = data.styles[si];
        if (cv !== undefined && cv !== null && f !== null) cell.cv = cv;
        if (cell.f === undefined && cell.v === undefined && !cell.s) continue;
        s.cells.set(key(r, c), cell);
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      }
      s.rows = Math.min(MAXR, Math.max(1000, maxR + 200));
      s.cols = Math.min(MAXC, Math.max(26, maxC + 6));
      for (const [c, w] of sd.colW) s.colW.set(c, w);
      for (const [r, h] of sd.rowH) s.rowH.set(r, h);
      s.merges = sd.merges.map((m) => norm(m));
      s.freezeR = sd.freezeR || 0;
      s.freezeC = sd.freezeC || 0;
      s.filter = sd.filter ?? null;
      this.sheets.push(s);
      this.byId.set(s.id, s);
      if (s.filter) this.computeHidden(s);
    }
    this.undoStack = [];
    this.redoStack = [];
    this.rebuild();
    this.emit();
  }

  /** Plain data for saving (styles interned into a table). */
  toData(withValues = true): BookData {
    const styles: Style[] = [];
    const index = new Map<Style, number>();
    const keyOf = new Map<string, number>();
    const intern = (s?: Style) => {
      if (!s) return -1;
      const hit = index.get(s);
      if (hit !== undefined) return hit;
      const k = JSON.stringify(s);
      let i = keyOf.get(k);
      if (i === undefined) {
        i = styles.length;
        styles.push(s);
        keyOf.set(k, i);
      }
      index.set(s, i);
      return i;
    };
    const sheets: SheetData[] = this.sheets.map((s) => {
      const cells: CellData[] = [];
      for (const [k, cell] of s.cells) {
        const r = keyR(k);
        const c = keyC(k);
        const cd: CellData = [r, c, cell.f !== undefined ? null : (cell.v ?? null), cell.f ?? null, intern(cell.s)];
        if (cell.f !== undefined && withValues) cd.push(this.vals.get(gid(s.id, r, c)) ?? null);
        cells.push(cd);
      }
      cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return { name: s.name, cells, colW: [...s.colW], rowH: [...s.rowH], merges: s.merges, freezeR: s.freezeR, freezeC: s.freezeC, filter: s.filter };
    });
    return { sheets, styles };
  }

  // ---------- dependency graph ----------
  private parsed(f: string): Node | null {
    let n = this.ast.get(f);
    if (n === undefined) {
      try {
        n = parse(f);
      } catch {
        n = null;
      }
      if (this.ast.size > 200000) this.ast.clear();
      this.ast.set(f, n);
    }
    return n;
  }

  private sidOf(name: string | undefined, host: number): number | null {
    if (name === undefined) return host;
    const l = name.toLowerCase();
    return this.sheets.find((s) => s.name.toLowerCase() === l)?.id ?? null;
  }

  private register(sid: number, r: number, c: number, f: string) {
    const g = gid(sid, r, c);
    const node = this.parsed(f);
    const recs: DepRec[] = [];
    if (node) {
      walk(node, (n) => {
        if (n.k === "fn") {
          if (VOLATILE.has(n.name)) this.volatile.add(g);
          if (!FN[n.name]) this.unsupported.add(g);
        } else if (n.k === "ref") {
          const ts = this.sidOf(n.sheet, sid);
          if (ts === null) return;
          const tg = gid(ts, n.r, n.c);
          let set = this.single.get(tg);
          if (!set) this.single.set(tg, (set = new Set()));
          set.add(g);
          recs.push({ single: tg });
        } else if (n.k === "range") {
          const ts = this.sidOf(n.sheet, sid);
          if (ts === null) return;
          const e: RangeEntry = { sid: ts, r1: n.r1, c1: n.c1, r2: n.r2, c2: n.c2, dep: g };
          const lists: RangeEntry[][] = [];
          const b1 = n.r1 >> 6;
          const b2 = n.r2 >> 6;
          const push = (idx: Map<number, Map<number, RangeEntry[]>>, k: number) => {
            let m = idx.get(ts);
            if (!m) idx.set(ts, (m = new Map()));
            let l = m.get(k);
            if (!l) m.set(k, (l = []));
            l.push(e);
            lists.push(l);
          };
          if (b2 - b1 <= 32) for (let b = b1; b <= b2; b++) push(this.rowIdx, b);
          else if (n.c2 - n.c1 <= 32) for (let cc = n.c1; cc <= n.c2; cc++) push(this.colIdx, cc);
          else {
            let l = this.big.get(ts);
            if (!l) this.big.set(ts, (l = []));
            l.push(e);
            lists.push(l);
          }
          recs.push({ range: e, lists });
        }
      });
    }
    this.recs.set(g, recs);
  }

  private unregister(g: number) {
    const recs = this.recs.get(g);
    if (recs) {
      for (const rec of recs) {
        if (rec.single !== undefined) this.single.get(rec.single)?.delete(g);
        if (rec.range && rec.lists)
          for (const l of rec.lists) {
            const i = l.indexOf(rec.range);
            if (i >= 0) l.splice(i, 1);
          }
      }
    }
    this.recs.delete(g);
    this.volatile.delete(g);
    this.unsupported.delete(g);
  }

  private dependents(g: number, out: (d: number) => void) {
    const sid = gSid(g);
    const k = gKey(g);
    const r = keyR(k);
    const c = keyC(k);
    this.single.get(g)?.forEach(out);
    const hit = (l?: RangeEntry[]) => {
      if (!l) return;
      for (const e of l) if (r >= e.r1 && r <= e.r2 && c >= e.c1 && c <= e.c2) out(e.dep);
    };
    hit(this.rowIdx.get(sid)?.get(r >> 6));
    hit(this.colIdx.get(sid)?.get(c));
    hit(this.big.get(sid));
  }

  private isF(g: number) {
    return this.byId.get(gSid(g))?.cells.get(gKey(g))?.f !== undefined;
  }

  /** Recalculate everything reachable from `seeds`; cycles become #CIRC!. */
  private recalc(seeds: Iterable<number>, all = false) {
    let dirty: number[];
    if (all) dirty = [...seeds];
    else {
      const seen = new Set<number>();
      const queue: number[] = [];
      dirty = [];
      const add = (g: number) => {
        if (seen.has(g)) return;
        seen.add(g);
        queue.push(g);
        if (this.isF(g)) dirty.push(g);
      };
      for (const s of seeds) add(s);
      for (const v of this.volatile) add(v);
      for (let i = 0; i < queue.length; i++) this.dependents(queue[i], add);
    }
    for (const g of dirty) this.vals.delete(g);
    this.computeAll(dirty);
    let n = 0;
    if (dirty.length < 50000) {
      for (const v of this.vals.values()) if (v === ERR.circ) n++;
    } else for (const g of dirty) if (this.vals.get(g) === ERR.circ) n++;
    this.circular = n;
  }

  /**
   * Demand-driven evaluation with an explicit stack (no recursion, so 100k-long chains are fine).
   * A formula reading a formula cell that has no value yet records it as missing; the reader is retried
   * after the missing cells are computed. A missing cell already on the stack is a cycle.
   */
  private computeAll(list: number[]) {
    const onStack = new Set<number>();
    const stack: number[] = [];
    const missing: number[] = [];
    this.missing = missing;
    try {
      for (const start of list) {
        if (this.vals.has(start)) continue;
        stack.push(start);
        while (stack.length) {
          const top = stack[stack.length - 1];
          if (this.vals.has(top)) {
            stack.pop();
            onStack.delete(top);
            continue;
          }
          onStack.add(top);
          missing.length = 0;
          const v = this.evalCell(top);
          if (!missing.length) {
            this.vals.set(top, v);
            stack.pop();
            onStack.delete(top);
            continue;
          }
          const need = [...new Set(missing)];
          for (const m of need) {
            if (onStack.has(m) || m === top) this.vals.set(m, ERR.circ);
            else stack.push(m);
          }
        }
      }
    } finally {
      this.missing = null;
    }
  }

  private missing: number[] | null = null;

  private evalCell(g: number): Scalar {
    const sid = gSid(g);
    const k = gKey(g);
    const cell = this.byId.get(sid)?.cells.get(k);
    if (!cell || cell.f === undefined) return null;
    if (this.unsupported.has(g) && cell.cv !== undefined) return cell.cv;
    const node = this.parsed(cell.f);
    if (!node) return ERR.syntax;
    this.ctx.sid = sid;
    this.ctx.r = keyR(k);
    this.ctx.c = keyC(k);
    let v: Scalar;
    try {
      v = scalar(evaluate(node, this.ctx), this.ctx);
    } catch {
      v = ERR.value;
    }
    if (v === null) v = 0;
    if (typeof v === "number" && !isFinite(v)) v = ERR.num;
    return v;
  }

  /** Re-register every formula and recalculate all (after structural changes and loads). */
  rebuild() {
    this.vals.clear();
    this.recs.clear();
    this.single.clear();
    this.rowIdx.clear();
    this.colIdx.clear();
    this.big.clear();
    this.volatile.clear();
    this.unsupported.clear();
    this.byId.clear();
    for (const s of this.sheets) this.byId.set(s.id, s);
    const all: number[] = [];
    for (const s of this.sheets)
      for (const [k, cell] of s.cells)
        if (cell.f !== undefined) {
          this.register(s.id, keyR(k), keyC(k), cell.f);
          all.push(s.id * SHIFT + k);
        }
    this.circular = 0;
    this.recalc(all, true);
  }

  /** F9: recalculate volatile functions (and everything, to be safe). */
  recalcAll() {
    this.rebuild();
    this.emit();
  }

  // ---------- history ----------
  private record(h: Hist) {
    if (this.batching) {
      this.batching.push(h);
      return;
    }
    this.undoStack.push(h);
    if (this.undoStack.length > HISTORY_MAX) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Group several changes into one undo step. */
  batch<T>(fn: () => T): T {
    const outer = this.batching === null;
    if (outer) this.batching = [];
    this.batchDepth++;
    try {
      return fn();
    } finally {
      this.batchDepth--;
      if (outer) {
        const items = this.batching!;
        this.batching = null;
        if (items.length) this.record(items.length === 1 ? items[0] : { t: "multi", items });
        this.emit();
      }
    }
  }

  canUndo() {
    return this.undoStack.length > 0;
  }
  canRedo() {
    return this.redoStack.length > 0;
  }
  undo() {
    const h = this.undoStack.pop();
    if (!h) return false;
    this.applyHist(h, true);
    this.redoStack.push(h);
    this.emit();
    return true;
  }
  redo() {
    const h = this.redoStack.pop();
    if (!h) return false;
    this.applyHist(h, false);
    this.undoStack.push(h);
    this.emit();
    return true;
  }
  private applyHist(h: Hist, back: boolean) {
    switch (h.t) {
      case "cells":
        this.applyRaw(
          h.sid,
          h.items.map(([r, c, b, a]) => [r, c, back ? b : a]),
        );
        break;
      case "props": {
        const s = this.byId.get(h.sid);
        if (s) applyProps(s, back ? h.before : h.after);
        break;
      }
      case "snap":
        this.restore(back ? h.before : h.after);
        break;
      case "multi": {
        const items = back ? [...h.items].reverse() : h.items;
        for (const i of items) this.applyHist(i, back);
        break;
      }
    }
  }

  private snapshot(): Snap {
    return { sheets: this.sheets.map(cloneSheet), nextId: this.nextId };
  }
  private restore(s: Snap) {
    this.sheets = s.sheets.map(cloneSheet);
    this.nextId = s.nextId;
    this.rebuild();
  }

  /** Run a structural change with a whole-book snapshot for undo. */
  private structural(fn: () => void) {
    const before = this.snapshot();
    fn();
    this.rebuild();
    this.record({ t: "snap", before, after: this.snapshot() });
    this.emit();
  }

  // ---------- cell edits ----------
  private applyRaw(sid: number, list: [number, number, Cell | undefined][]) {
    const s = this.byId.get(sid);
    if (!s) return;
    const seeds: number[] = [];
    for (const [r, c, cell] of list) {
      const k = key(r, c);
      const g = sid * SHIFT + k;
      const old = s.cells.get(k);
      if (old?.f !== undefined) {
        this.unregister(g);
        this.vals.delete(g);
      }
      if (cell && (cell.f !== undefined || cell.v !== undefined || cell.s)) s.cells.set(k, cell);
      else s.cells.delete(k);
      if (cell?.f !== undefined) this.register(sid, r, c, cell.f);
      if (old?.f !== cell?.f || old?.v !== cell?.v || cell?.f !== undefined) seeds.push(g);
      if (r >= s.rows - 1) s.rows = Math.min(MAXR, r + 200);
      if (c >= s.cols - 1) s.cols = Math.min(MAXC, c + 6);
    }
    if (seeds.length) this.recalc(seeds);
  }

  /** Set cells; `undefined` clears. One undo step. */
  setCells(sid: number, list: [number, number, Cell | undefined][]) {
    const s = this.byId.get(sid);
    if (!s || !list.length) return;
    const items: [number, number, Cell | undefined, Cell | undefined][] = [];
    for (const [r, c, cell] of list) {
      const before = s.cells.get(key(r, c));
      if (before === cell) continue;
      if (before && cell && before.f === cell.f && before.v === cell.v && sameStyle(before.s, cell.s) && isErrEq(before.v, cell.v)) continue;
      items.push([r, c, before, cell]);
    }
    if (!items.length) return;
    this.applyRaw(
      sid,
      items.map(([r, c, , a]) => [r, c, a]),
    );
    this.record({ t: "cells", sid, items });
    this.emit();
  }

  setInput(sid: number, r: number, c: number, text: string) {
    this.setCells(sid, [[r, c, cellFromInput(text, this.get(sid, r, c))]]);
  }

  /** Change sheet properties (sizes, merges, freeze, filter) as one undo step. */
  setProps(sid: number, fn: (s: Sheet) => void) {
    const s = this.byId.get(sid);
    if (!s) return;
    const before = propsOf(s);
    fn(s);
    this.record({ t: "props", sid, before, after: propsOf(s) });
    this.emit();
  }

  /** Grow the visible grid without an undo step (scrolling near the end). */
  grow(sid: number, rows: number, cols: number) {
    const s = this.byId.get(sid);
    if (!s) return;
    const nr = Math.min(MAXR, Math.max(s.rows, rows));
    const nc = Math.min(MAXC, Math.max(s.cols, cols));
    if (nr === s.rows && nc === s.cols) return;
    s.rows = nr;
    s.cols = nc;
    this.emit();
  }

  /** Apply a style patch to rectangles. `undefined` field values remove that field. */
  styleCells(sid: number, rects: Rect[], patch: Partial<Style> | ((s: Style | undefined, r: number, c: number) => Style | undefined)) {
    const s = this.byId.get(sid);
    if (!s) return;
    const list: [number, number, Cell | undefined][] = [];
    for (const rc0 of rects) {
      const rc = this.clampRect(s, rc0);
      for (let r = rc.r1; r <= rc.r2; r++) {
        if (s.hidden.has(r)) continue;
        for (let c = rc.c1; c <= rc.c2; c++) {
          const old = s.cells.get(key(r, c));
          const ns = typeof patch === "function" ? patch(old?.s, r, c) : cleanStyle({ ...old?.s, ...patch });
          if (sameStyle(ns, old?.s)) continue;
          const cell: Cell | undefined = old ? { ...old, s: ns } : ns ? { s: ns } : undefined;
          if (cell && !cell.s) delete cell.s;
          list.push([r, c, cell]);
        }
      }
    }
    this.setCells(sid, list);
  }

  /** Clamp whole-row/column selections to the used area so styling 1M rows stays fast. */
  clampRect(s: Sheet, rc: Rect): Rect {
    return { r1: rc.r1, c1: rc.c1, r2: Math.min(rc.r2, s.rows - 1), c2: Math.min(rc.c2, s.cols - 1) };
  }

  clear(sid: number, rects: Rect[], what: "all" | "contents" | "formats") {
    const s = this.byId.get(sid);
    if (!s) return;
    const list: [number, number, Cell | undefined][] = [];
    for (const rc0 of rects) {
      const rc = this.clampRect(s, rc0);
      const area = (rc.r2 - rc.r1 + 1) * (rc.c2 - rc.c1 + 1);
      const visit = (r: number, c: number, old: Cell) => {
        if (s.hidden.has(r)) return;
        if (what === "all") list.push([r, c, undefined]);
        else if (what === "contents") list.push([r, c, old.s ? { s: old.s } : undefined]);
        else if (old.s) list.push([r, c, old.f !== undefined || old.v !== undefined ? { v: old.v, f: old.f, cv: old.cv } : undefined]);
      };
      if (area > s.cells.size) {
        for (const [k, old] of s.cells) {
          const r = keyR(k);
          const c = keyC(k);
          if (r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2) visit(r, c, old);
        }
      } else
        for (let r = rc.r1; r <= rc.r2; r++)
          for (let c = rc.c1; c <= rc.c2; c++) {
            const old = s.cells.get(key(r, c));
            if (old) visit(r, c, old);
          }
    }
    for (const it of list) if (it[2] && it[2].f === undefined) delete it[2].f;
    this.setCells(sid, list);
  }

  // ---------- rows and columns ----------
  insert(sid: number, axis: "r" | "c", at: number, n: number) {
    this.structural(() => this.moveAxis(sid, axis, at, n));
  }
  remove(sid: number, axis: "r" | "c", at: number, n: number) {
    this.structural(() => this.moveAxis(sid, axis, at, -n));
  }

  private moveAxis(sid: number, axis: "r" | "c", at: number, n: number) {
    const s = this.byId.get(sid)!;
    const end = at - n; // for deletes
    const mv = (x: number): number | null => {
      if (n > 0) return x >= at ? x + n : x;
      if (x < at) return x;
      if (x < end) return null;
      return x + n;
    };
    // formulas in every sheet
    for (const sh of this.sheets) {
      const next = new Map<number, Cell>();
      for (const [k, cell] of sh.cells) {
        let r = keyR(k);
        let c = keyC(k);
        if (sh === s) {
          const x = mv(axis === "r" ? r : c);
          if (x === null) continue;
          if (axis === "r") r = x;
          else c = x;
          if (r >= MAXR || c >= MAXC) continue;
        }
        const nc = cell.f !== undefined ? { ...cell, f: adjustFormula(cell.f, sh.name, s.name, axis, at, n) } : cell;
        next.set(key(r, c), nc);
      }
      sh.cells = next;
    }
    const sizes = axis === "r" ? s.rowH : s.colW;
    const ns = new Map<number, number>();
    for (const [i, w] of sizes) {
      const x = mv(i);
      if (x !== null) ns.set(x, w);
    }
    if (axis === "r") s.rowH = ns;
    else s.colW = ns;
    s.merges = s.merges
      .map((m) => {
        const lo = axis === "r" ? m.r1 : m.c1;
        const hi = axis === "r" ? m.r2 : m.c2;
        let nlo: number, nhi: number;
        if (n > 0) {
          nlo = lo >= at ? lo + n : lo;
          nhi = hi >= at ? hi + n : hi;
        } else {
          if (lo >= at && hi < end) return null;
          nlo = lo < at ? lo : lo < end ? at : lo + n;
          nhi = hi < at ? hi : hi < end ? at - 1 : hi + n;
        }
        return axis === "r" ? { ...m, r1: nlo, r2: nhi } : { ...m, c1: nlo, c2: nhi };
      })
      .filter((m): m is Rect => !!m && (m.r1 !== m.r2 || m.c1 !== m.c2));
    if (axis === "r") s.rows = Math.min(MAXR, Math.max(1, s.rows + n));
    else s.cols = Math.min(MAXC, Math.max(1, s.cols + n));
    if (s.filter) {
      const f = s.filter;
      if (axis === "r") {
        const r = mv(f.r);
        if (r === null) s.filter = null;
        else {
          f.r = r;
          f.r2 = Math.max(r, n > 0 ? (f.r2 >= at ? f.r2 + n : f.r2) : f.r2 < at ? f.r2 : f.r2 < end ? at - 1 : f.r2 + n);
        }
      } else {
        const crit: Record<number, string[]> = {};
        for (const [c, v] of Object.entries(f.crit)) {
          const x = mv(+c);
          if (x !== null) crit[x] = v;
        }
        f.crit = crit;
        f.c1 = n > 0 ? (f.c1 >= at ? f.c1 + n : f.c1) : f.c1 < at ? f.c1 : f.c1 < end ? at : f.c1 + n;
        f.c2 = n > 0 ? (f.c2 >= at ? f.c2 + n : f.c2) : f.c2 < at ? f.c2 : f.c2 < end ? at - 1 : f.c2 + n;
        if (f.c2 < f.c1) s.filter = null;
      }
      this.computeHidden(s);
    }
  }

  // ---------- sheets ----------
  uniqueName(base: string) {
    const names = new Set(this.sheets.map((s) => s.name.toLowerCase()));
    if (!names.has(base.toLowerCase())) return base;
    let i = 2;
    const stem = base.replace(/\s*\(\d+\)$/, "").replace(/\d+$/, "") || base;
    while (names.has(`${stem}${i}`.toLowerCase())) i++;
    return `${stem}${i}`;
  }
  addSheet(at?: number, name?: string): number {
    let id = 0;
    this.structural(() => {
      id = this.nextId++;
      const s = newSheet(id, this.uniqueName(name ?? `Sheet${this.sheets.length + 1}`));
      this.sheets.splice(at ?? this.sheets.length, 0, s);
    });
    return id;
  }
  duplicateSheet(sid: number): number {
    let id = 0;
    this.structural(() => {
      const src = this.byId.get(sid)!;
      id = this.nextId++;
      const copy = cloneSheet(src);
      copy.id = id;
      copy.name = this.uniqueName(`${src.name} copy`);
      this.sheets.splice(this.sheets.indexOf(src) + 1, 0, copy);
    });
    return id;
  }
  renameSheet(sid: number, name: string): boolean {
    const s = this.byId.get(sid);
    const clean = name.trim().slice(0, 31);
    if (!s || !clean || /[\\/?*[\]:]/.test(clean)) return false;
    if (this.sheets.some((x) => x !== s && x.name.toLowerCase() === clean.toLowerCase())) return false;
    if (clean === s.name) return true;
    this.structural(() => {
      const old = s.name;
      for (const sh of this.sheets)
        for (const [k, cell] of sh.cells)
          if (cell.f !== undefined && cell.f.toLowerCase().includes(old.toLowerCase())) sh.cells.set(k, { ...cell, f: renameSheetRefs(cell.f, old, clean) });
      s.name = clean;
    });
    return true;
  }
  deleteSheet(sid: number) {
    if (this.sheets.length <= 1) return;
    this.structural(() => {
      const s = this.byId.get(sid)!;
      this.sheets = this.sheets.filter((x) => x !== s);
      for (const sh of this.sheets)
        for (const [k, cell] of sh.cells)
          if (cell.f !== undefined && cell.f.toLowerCase().includes(s.name.toLowerCase())) sh.cells.set(k, { ...cell, f: renameSheetRefs(cell.f, s.name, null) });
    });
  }
  moveSheet(sid: number, to: number) {
    const from = this.sheets.findIndex((s) => s.id === sid);
    if (from < 0 || to < 0 || to >= this.sheets.length || to === from) return;
    this.structural(() => {
      const [s] = this.sheets.splice(from, 1);
      this.sheets.splice(to, 0, s);
    });
  }

  // ---------- merges ----------
  mergeAt(s: Sheet, r: number, c: number): Rect | undefined {
    for (const m of s.merges) if (r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) return m;
    return undefined;
  }
  merge(sid: number, rc: Rect) {
    if (rc.r1 === rc.r2 && rc.c1 === rc.c2) return;
    this.batch(() => {
      const s = this.byId.get(sid)!;
      const list: [number, number, Cell | undefined][] = [];
      for (let r = rc.r1; r <= rc.r2; r++)
        for (let c = rc.c1; c <= rc.c2; c++) {
          if (r === rc.r1 && c === rc.c1) continue;
          const old = s.cells.get(key(r, c));
          if (old && (old.v !== undefined || old.f !== undefined)) list.push([r, c, old.s ? { s: old.s } : undefined]);
        }
      this.setCells(sid, list);
      this.setProps(sid, (sh) => {
        sh.merges = sh.merges.filter((m) => !overlaps(m, rc));
        sh.merges.push({ ...rc });
      });
    });
  }
  unmerge(sid: number, rc: Rect) {
    this.setProps(sid, (sh) => {
      sh.merges = sh.merges.filter((m) => !overlaps(m, rc));
    });
  }

  // ---------- sort ----------
  sort(sid: number, rc: Rect, col: number, asc: boolean) {
    const s = this.byId.get(sid)!;
    const r2 = Math.min(rc.r2, this.usedRows(s) - 1);
    if (r2 <= rc.r1) return;
    this.structural(() => {
      const rows: { r: number; v: Scalar; cells: (Cell | undefined)[] }[] = [];
      for (let r = rc.r1; r <= r2; r++) {
        if (s.hidden.has(r)) continue;
        const cells: (Cell | undefined)[] = [];
        for (let c = rc.c1; c <= rc.c2; c++) cells.push(s.cells.get(key(r, c)));
        rows.push({ r, v: this.value(sid, r, col), cells });
      }
      const slots = rows.map((x) => x.r);
      rows.sort((a, b) => {
        const ea = a.v === null || a.v === "";
        const eb = b.v === null || b.v === "";
        if (ea || eb) return ea === eb ? a.r - b.r : ea ? 1 : -1;
        const ra = isErr(a.v) ? 3 : 0;
        const rb = isErr(b.v) ? 3 : 0;
        if (ra !== rb) return ra - rb;
        let d = typeof a.v === "string" && typeof b.v === "string" ? a.v.localeCompare(b.v, undefined, { sensitivity: "base", numeric: true }) : compare(a.v, b.v);
        if (!asc) d = -d;
        return d || a.r - b.r;
      });
      rows.forEach((row, i) => {
        const nr = slots[i];
        row.cells.forEach((cell, j) => {
          const k = key(nr, rc.c1 + j);
          if (!cell) s.cells.delete(k);
          else s.cells.set(k, cell.f !== undefined ? { ...cell, f: shiftFormula(cell.f, nr - row.r, 0) } : cell);
        });
      });
    });
  }

  /** Rows that contain data (+1), for clamping. */
  usedRows(s: Sheet) {
    let m = 0;
    for (const k of s.cells.keys()) {
      const r = keyR(k);
      if (r + 1 > m) m = r + 1;
    }
    return m;
  }
  usedCols(s: Sheet) {
    let m = 0;
    for (const k of s.cells.keys()) {
      const c = keyC(k);
      if (c + 1 > m) m = c + 1;
    }
    return m;
  }

  // ---------- fill ----------
  /** Fill handle: extend `src` into `dst` (dst contains src and grows in one direction). */
  fill(sid: number, src: Rect, dst: Rect, series = true) {
    const s = this.byId.get(sid)!;
    const list: [number, number, Cell | undefined][] = [];
    const vertical = dst.c1 === src.c1 && dst.c2 === src.c2;
    if (vertical) {
      const dir: 1 | -1 = dst.r2 > src.r2 ? 1 : -1;
      const count = dir === 1 ? dst.r2 - src.r2 : src.r1 - dst.r1;
      if (count <= 0) return;
      for (let c = src.c1; c <= src.c2; c++) {
        const cells: (Cell | undefined)[] = [];
        for (let r = src.r1; r <= src.r2; r++) cells.push(s.cells.get(key(r, c)));
        fillLine(cells, count, dir, series).forEach((o, i) => {
          const tr = dir === 1 ? src.r2 + 1 + i : src.r1 - 1 - i;
          let cell = o.cell;
          if (cell?.f !== undefined && o.from >= 0) cell = { ...cell, f: shiftFormula(cell.f, tr - (src.r1 + o.from), 0) };
          if (cell) delete cell.cv;
          list.push([tr, c, cell]);
        });
      }
    } else {
      const dir: 1 | -1 = dst.c2 > src.c2 ? 1 : -1;
      const count = dir === 1 ? dst.c2 - src.c2 : src.c1 - dst.c1;
      if (count <= 0) return;
      for (let r = src.r1; r <= src.r2; r++) {
        const cells: (Cell | undefined)[] = [];
        for (let c = src.c1; c <= src.c2; c++) cells.push(s.cells.get(key(r, c)));
        fillLine(cells, count, dir, series).forEach((o, i) => {
          const tc = dir === 1 ? src.c2 + 1 + i : src.c1 - 1 - i;
          let cell = o.cell;
          if (cell?.f !== undefined && o.from >= 0) cell = { ...cell, f: shiftFormula(cell.f, 0, tc - (src.c1 + o.from)) };
          if (cell) delete cell.cv;
          list.push([r, tc, cell]);
        });
      }
    }
    this.setCells(sid, list);
  }

  /** Paste a block of cells at (r, c). Formulas shift by the distance moved unless `keepRefs` (cut). */
  paste(sid: number, r: number, c: number, block: (Cell | undefined)[][], from: { r: number; c: number } | null, target?: Rect) {
    const h = block.length;
    const w = Math.max(...block.map((row) => row.length));
    if (!h || !w) return;
    // Tile across a larger selection that is an exact multiple of the block.
    let th = h;
    let tw = w;
    if (target) {
      const rh = target.r2 - target.r1 + 1;
      const rw = target.c2 - target.c1 + 1;
      if (rh % h === 0 && rw % w === 0) {
        th = rh;
        tw = rw;
      }
    }
    const list: [number, number, Cell | undefined][] = [];
    for (let i = 0; i < th; i++)
      for (let j = 0; j < tw; j++) {
        const tr = r + i;
        const tc = c + j;
        if (tr >= MAXR || tc >= MAXC) continue;
        let cell = block[i % h][j % w];
        if (cell?.f !== undefined && from) cell = { ...cell, f: shiftFormula(cell.f, tr - (from.r + (i % h)), tc - (from.c + (j % w))) };
        list.push([tr, tc, cell ? { ...cell } : undefined]);
      }
    this.setCells(sid, list);
  }

  // ---------- filter ----------
  computeHidden(s: Sheet) {
    s.hidden = new Set();
    const f = s.filter;
    if (!f) return;
    const cols = Object.entries(f.crit).map(([c, list]) => [+c, new Set(list)] as const);
    if (!cols.length) return;
    for (let r = f.r + 1; r <= f.r2; r++) {
      for (const [c, set] of cols) {
        if (!set.has(this.display(s.id, r, c).text)) {
          s.hidden.add(r);
          break;
        }
      }
    }
  }
  setFilter(sid: number, f: Filter | null) {
    this.setProps(sid, (s) => {
      s.filter = f;
      this.computeHidden(s);
    });
  }
  /** Distinct display values (with counts) of a column inside the filter range. */
  columnValues(sid: number, c: number, r1: number, r2: number): { text: string; n: number }[] {
    const m = new Map<string, number>();
    for (let r = r1; r <= r2; r++) {
      const t = this.display(sid, r, c).text;
      m.set(t, (m.get(t) ?? 0) + 1);
    }
    return [...m].map(([text, n]) => ({ text, n })).sort((a, b) => (a.text === "" ? 1 : b.text === "" ? -1 : a.text.localeCompare(b.text, undefined, { numeric: true })));
  }
}

function isErrEq(a: Scalar | undefined, b: Scalar | undefined) {
  if (isErr(a) || isErr(b)) return isErr(a) && isErr(b) && a.e === b.e;
  return true;
}

// ---------- fill handle ----------

const SERIES: string[][] = [
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ["Q1", "Q2", "Q3", "Q4"],
];

function matchCase(word: string, like: string) {
  if (like === like.toUpperCase()) return word.toUpperCase();
  if (like === like.toLowerCase()) return word.toLowerCase();
  return word;
}

/**
 * Values for a fill along one line. `src` = source cells in fill order; returns `count` new cells continuing
 * the pattern forward (`dir` 1) or backward (`dir` -1). `offset(i)` = how far the i-th new cell is from the
 * source cell it was derived from (for formula shifting).
 */
export function fillLine(src: (Cell | undefined)[], count: number, dir: 1 | -1, series = true): { cell: Cell | undefined; from: number }[] {
  const n = src.length;
  const out: { cell: Cell | undefined; from: number }[] = [];
  const nums = src.every((c) => c && c.f === undefined && typeof c.v === "number");
  const order = dir === 1 ? src : [...src].reverse();
  if (series && nums && (n >= 2 || (n === 1 && isDateFormat(src[0]!.s?.nf)))) {
    const vals = order.map((c) => c!.v as number);
    const step = n >= 2 ? (vals[n - 1] - vals[0]) / (n - 1) : dir;
    for (let i = 1; i <= count; i++) out.push({ cell: { ...order[n - 1]!, v: +(vals[n - 1] + step * i).toPrecision(15) }, from: -1 });
    return out;
  }
  // text with a trailing number: "Item 1", "Q1 2026"? only trailing
  if (series && src.every((c) => c && c.f === undefined && typeof c.v === "string" && /\d+$/.test(c.v))) {
    const parts = order.map((c) => /^(.*?)(\d+)$/.exec(c!.v as string)!);
    const same = parts.every((p) => p[1] === parts[0][1]);
    if (same) {
      const ns = parts.map((p) => +p[2]);
      const step = n >= 2 ? (ns[n - 1] - ns[0]) / (n - 1) : dir;
      if (Number.isInteger(step)) {
        const width = parts[n - 1][2].length;
        const zero = parts[n - 1][2].startsWith("0");
        for (let i = 1; i <= count; i++) {
          const x = Math.max(0, ns[n - 1] + step * i);
          out.push({ cell: { ...order[n - 1]!, v: parts[0][1] + (zero ? String(x).padStart(width, "0") : String(x)) }, from: -1 });
        }
        return out;
      }
    }
  }
  // day and month names
  if (series && src.every((c) => c && c.f === undefined && typeof c.v === "string")) {
    for (const list of SERIES) {
      const idx = order.map((c) => list.findIndex((w) => w.toLowerCase() === (c!.v as string).toLowerCase()));
      if (idx.every((i) => i >= 0)) {
        const step = n >= 2 ? idx[1] - idx[0] : dir;
        for (let i = 1; i <= count; i++) {
          const j = (((idx[n - 1] + step * i) % list.length) + list.length) % list.length;
          out.push({ cell: { ...order[n - 1]!, v: matchCase(list[j], order[n - 1]!.v as string) }, from: -1 });
        }
        return out;
      }
    }
  }
  // repeat the pattern (formulas shift)
  for (let i = 1; i <= count; i++) {
    const j = (n - 1 + i) % n; // index into order
    const base = order[j];
    const srcIndex = dir === 1 ? j : n - 1 - j;
    out.push({ cell: base ? { ...base } : undefined, from: srcIndex });
  }
  return out;
}
