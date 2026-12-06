/// <reference lib="webworker" />
// csv-viewer worker: streams a CSV/TSV file in, keeps the rows here (one copy, off the main thread) and answers
// sort/search queries and row windows, so files with millions of rows stay smooth.
import { CsvStream, sniffDelim } from "./csvstream";
import { quoteCell, toNumber } from "../_data/csv";

export type CsvIn =
  | { type: "load"; job: number; file?: File; text?: string; delim: string; header: boolean }
  | { type: "header"; job: number; header: boolean }
  | { type: "query"; job: number; q: number; sortCol: number; sortDir: 1 | -1 | 0; search: string; searchCol: number; caseSensitive: boolean }
  | { type: "rows"; job: number; q: number; start: number; end: number }
  | { type: "export"; job: number; delim: string }
  | { type: "row"; job: number; index: number };

export type CsvOut =
  | { type: "progress"; job: number; bytes: number; total: number; rows: number }
  | { type: "ready"; job: number; headers: string[]; rows: number; cols: number; delim: string; numeric: boolean[] }
  | { type: "view"; job: number; q: number; count: number; ms: number }
  | { type: "rows"; job: number; q: number; start: number; rows: string[][]; index: number[] }
  | { type: "export"; job: number; blob: Blob; count: number }
  | { type: "row"; job: number; index: number; row: string[] }
  | { type: "error"; job: number; message: string };

const post = (m: CsvOut) => (self as unknown as Worker).postMessage(m);

let job = 0;
let all: string[][] = [];
let header = true;
let cols = 0;
let delimUsed = ",";
let view: Uint32Array = new Uint32Array(0);
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const dataStart = () => (header && all.length ? 1 : 0);
const headers = () => {
  const h = header && all.length ? all[0] : [];
  return Array.from({ length: cols }, (_, i) => (h[i] ?? "").trim() || `Column ${i + 1}`);
};

function numericCols(): boolean[] {
  const start = dataStart();
  const sample = all.slice(start, start + 500);
  return Array.from({ length: cols }, (_, c) => {
    let num = 0;
    let filled = 0;
    for (const r of sample) {
      const v = r[c];
      if (v == null || v.trim() === "") continue;
      filled++;
      if (toNumber(v) !== null) num++;
    }
    return filled > 0 && num / filled >= 0.8;
  });
}

function ready() {
  cols = all.reduce((m, r) => Math.max(m, r.length), 0);
  const start = dataStart();
  view = new Uint32Array(Math.max(0, all.length - start));
  for (let i = 0; i < view.length; i++) view[i] = i + start;
  post({ type: "ready", job, headers: headers(), rows: view.length, cols, delim: delimUsed, numeric: numericCols() });
}

async function load(m: Extract<CsvIn, { type: "load" }>) {
  job = m.job;
  all = [];
  header = m.header;
  const total = m.file ? m.file.size : (m.text?.length ?? 0);
  let delim = m.delim;
  let parser: CsvStream | null = null;
  let bytes = 0;
  let lastPost = 0;
  const feed = (chunk: string) => {
    if (!parser) {
      if (chunk.charCodeAt(0) === 0xfeff) chunk = chunk.slice(1);
      if (delim === "auto") delim = sniffDelim(chunk.slice(0, 65536));
      delimUsed = delim;
      parser = new CsvStream(delim);
    }
    const rows = parser.push(chunk);
    for (const r of rows) all.push(r);
  };
  try {
    if (m.file) {
      const reader = m.file.stream().pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (m.job !== job) {
          reader.cancel().catch(() => {});
          return;
        }
        if (done) break;
        feed(value);
        bytes += value.length;
        const now = Date.now();
        if (now - lastPost > 120) {
          lastPost = now;
          post({ type: "progress", job, bytes: Math.min(bytes, total), total, rows: all.length });
        }
      }
    } else {
      const text = m.text ?? "";
      for (let i = 0; i < text.length; i += 1 << 20) feed(text.slice(i, i + (1 << 20)));
    }
    if (!parser) feed("");
    for (const r of (parser as unknown as CsvStream).end()) all.push(r);
    ready();
  } catch (e) {
    post({ type: "error", job, message: e instanceof Error ? e.message : String(e) });
  }
}

function query(m: Extract<CsvIn, { type: "query" }>) {
  const t0 = performance.now();
  const start = dataStart();
  const n = all.length - start;
  let idx: number[] | Uint32Array;
  const needle = m.caseSensitive ? m.search : m.search.toLowerCase();
  if (needle) {
    const out: number[] = [];
    for (let i = start; i < all.length; i++) {
      const r = all[i];
      if (m.searchCol >= 0) {
        const v = r[m.searchCol] ?? "";
        if ((m.caseSensitive ? v : v.toLowerCase()).includes(needle)) out.push(i);
      } else {
        for (let c = 0; c < r.length; c++) {
          const v = r[c];
          if ((m.caseSensitive ? v : v.toLowerCase()).includes(needle)) {
            out.push(i);
            break;
          }
        }
      }
    }
    idx = out;
  } else {
    idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i + start;
  }
  if (m.sortDir !== 0 && m.sortCol >= 0) {
    const c = m.sortCol;
    const dir = m.sortDir;
    const nums = new Float64Array(all.length);
    for (const i of idx) {
      const v = toNumber(all[i][c] ?? "");
      nums[i] = v === null ? NaN : v;
    }
    const arr = Array.from(idx);
    const empty = (i: number) => (all[i][c] ?? "").trim() === "";
    arr.sort((a, b) => {
      // Empty cells always last, numbers before text, numbers by value, text naturally.
      const ea = empty(a);
      const eb = empty(b);
      if (ea || eb) return ea === eb ? a - b : ea ? 1 : -1;
      const na = nums[a];
      const nb = nums[b];
      const an = !Number.isNaN(na);
      const bn = !Number.isNaN(nb);
      let r: number;
      if (an && bn) r = na - nb;
      else if (an !== bn) r = an ? -1 : 1;
      else r = collator.compare(all[a][c] ?? "", all[b][c] ?? "");
      return r === 0 ? a - b : r * dir;
    });
    idx = arr;
  }
  view = idx instanceof Uint32Array ? idx : Uint32Array.from(idx);
  post({ type: "view", job, q: m.q, count: view.length, ms: Math.round(performance.now() - t0) });
}

self.onmessage = (e: MessageEvent<CsvIn>) => {
  const m = e.data;
  if (m.type === "load") {
    void load(m);
    return;
  }
  if (m.job !== job) return;
  if (m.type === "header") {
    header = m.header;
    ready();
  } else if (m.type === "query") query(m);
  else if (m.type === "rows") {
    const s = Math.max(0, m.start);
    const end = Math.min(view.length, m.end);
    const rows: string[][] = [];
    const index: number[] = [];
    for (let i = s; i < end; i++) {
      rows.push(all[view[i]]);
      index.push(view[i] - dataStart() + 1);
    }
    post({ type: "rows", job, q: m.q, start: s, rows, index });
  } else if (m.type === "row") {
    post({ type: "row", job, index: m.index, row: all[view[m.index]] ?? [] });
  } else if (m.type === "export") {
    const d = m.delim;
    const parts: string[] = [];
    const line = (r: string[]) => Array.from({ length: cols }, (_, i) => quoteCell(r[i] ?? "", d)).join(d);
    if (header && all.length) parts.push(line(all[0]) + "\n");
    let buf: string[] = [];
    for (let i = 0; i < view.length; i++) {
      buf.push(line(all[view[i]]));
      if (buf.length >= 20000) {
        parts.push(buf.join("\n") + "\n");
        buf = [];
      }
    }
    if (buf.length) parts.push(buf.join("\n") + "\n");
    post({ type: "export", job, blob: new Blob(parts, { type: "text/csv;charset=utf-8" }), count: view.length });
  }
};
