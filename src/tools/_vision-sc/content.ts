// A small PDF content-stream tokenizer: enough to find operators with their operands and byte ranges, so whole
// blocks (marked content, text objects, XObject draws) can be cut out without re-encoding the rest. No DOM.

export type Tok =
  | { t: "num"; v: number }
  | { t: "name"; v: string }
  | { t: "str"; v: Uint8Array }
  | { t: "dict"; v: Record<string, Tok> }
  | { t: "arr"; v: Tok[] }
  | { t: "kw"; v: string };
export type Op = { op: string; args: Tok[]; start: number; end: number };

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

export function parse(b: Uint8Array): Op[] {
  let i = 0;
  const n = b.length;
  const ops: Op[] = [];
  let stack: Tok[] = [];
  let opStart = -1;

  const skipWs = () => {
    while (i < n) {
      if (WS.has(b[i])) i++;
      else if (b[i] === 37) while (i < n && b[i] !== 10 && b[i] !== 13) i++;
      else break;
    }
  };
  const literal = (): Uint8Array => {
    i++; // (
    const out: number[] = [];
    let depth = 1;
    while (i < n) {
      const ch = b[i++];
      if (ch === 92) {
        const e = b[i++];
        if (e === 110) out.push(10);
        else if (e === 114) out.push(13);
        else if (e === 116) out.push(9);
        else if (e === 98) out.push(8);
        else if (e === 102) out.push(12);
        else if (e === 13) {
          if (b[i] === 10) i++;
        } else if (e === 10) {
          /* line continuation */
        } else if (e >= 48 && e <= 55) {
          let v = e - 48;
          for (let k = 0; k < 2 && b[i] >= 48 && b[i] <= 55; k++) v = v * 8 + (b[i++] - 48);
          out.push(v & 255);
        } else out.push(e);
      } else if (ch === 40) {
        depth++;
        out.push(ch);
      } else if (ch === 41) {
        if (--depth === 0) break;
        out.push(ch);
      } else out.push(ch);
    }
    return Uint8Array.from(out);
  };
  const hex = (): Uint8Array => {
    i++; // <
    let s = "";
    while (i < n && b[i] !== 62) {
      if (!WS.has(b[i])) s += String.fromCharCode(b[i]);
      i++;
    }
    i++;
    if (s.length % 2) s += "0";
    const out = new Uint8Array(s.length / 2);
    for (let k = 0; k < out.length; k++) out[k] = parseInt(s.substr(k * 2, 2), 16) || 0;
    return out;
  };
  const word = () => {
    const s = i;
    while (i < n && !WS.has(b[i]) && !DELIM.has(b[i])) i++;
    return String.fromCharCode(...b.subarray(s, i));
  };
  const name = () => {
    i++; // /
    return word().replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  };
  const value = (): Tok | null => {
    skipWs();
    if (i >= n) return null;
    const ch = b[i];
    if (ch === 40) return { t: "str", v: literal() };
    if (ch === 60 && b[i + 1] === 60) {
      i += 2;
      const d: Record<string, Tok> = {};
      for (;;) {
        skipWs();
        if (i >= n) break;
        if (b[i] === 62 && b[i + 1] === 62) {
          i += 2;
          break;
        }
        if (b[i] !== 47) {
          // Malformed: skip one token.
          value();
          continue;
        }
        const k = name();
        const v = value();
        if (v) d[k] = v;
      }
      return { t: "dict", v: d };
    }
    if (ch === 60) return { t: "str", v: hex() };
    if (ch === 91) {
      i++;
      const a: Tok[] = [];
      for (;;) {
        skipWs();
        if (i >= n) break;
        if (b[i] === 93) {
          i++;
          break;
        }
        const v = value();
        if (v) a.push(v);
      }
      return { t: "arr", v: a };
    }
    if (ch === 47) return { t: "name", v: name() };
    if (ch === 93 || ch === 41 || ch === 62 || ch === 125 || ch === 123) {
      i++;
      return null;
    }
    const w = word();
    if (!w) {
      i++;
      return null;
    }
    const num = Number(w);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w) && Number.isFinite(num)) return { t: "num", v: num };
    return { t: "kw", v: w };
  };

  for (;;) {
    skipWs();
    if (i >= n) break;
    if (opStart < 0) opStart = i;
    const tok = value();
    if (!tok) continue;
    if (tok.t === "kw" && !["true", "false", "null"].includes(tok.v)) {
      if (tok.v === "ID") {
        // Inline image data: skip to whitespace + EI + whitespace.
        i++;
        while (i < n && !(WS.has(b[i - 1]) && b[i] === 69 && b[i + 1] === 73 && (i + 2 >= n || WS.has(b[i + 2])))) i++;
        i += 2;
        ops.push({ op: "BI-ID-EI", args: stack, start: opStart, end: i });
      } else ops.push({ op: tok.v, args: stack, start: opStart, end: i });
      stack = [];
      opStart = -1;
    } else stack.push(tok);
  }
  return ops;
}

/** Text drawn by a text-showing operator, as raw bytes joined (literal and hex strings). */
export function shownBytes(o: Op): Uint8Array | null {
  if (o.op === "Tj" || o.op === "'" || o.op === '"') {
    const s = o.args[o.args.length - 1];
    return s?.t === "str" ? s.v : null;
  }
  if (o.op === "TJ") {
    const a = o.args[0];
    if (a?.t !== "arr") return null;
    const parts = a.v.filter((x) => x.t === "str").map((x) => x.v as Uint8Array);
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let k = 0;
    for (const p of parts) out.set(p, (k += p.length) - p.length);
    return out;
  }
  return null;
}

/** Best-effort readable text of string bytes: UTF-16BE with BOM, two-byte text, or Latin-1. */
export function bytesText(v: Uint8Array): string {
  if (v[0] === 0xfe && v[1] === 0xff) return new TextDecoder("utf-16be").decode(v.subarray(2));
  let zeros = 0;
  for (let k = 0; k < v.length; k += 2) if (v[k] === 0) zeros++;
  if (v.length >= 4 && zeros >= v.length / 4) return new TextDecoder("utf-16be").decode(v);
  return String.fromCharCode(...v);
}

export type Range = [number, number];

/** Byte ranges of marked-content blocks (BDC/BMC ... EMC) whose opening op satisfies `match`. Nesting-aware. */
export function markedBlocks(ops: Op[], match: (o: Op) => boolean): Range[] {
  const out: Range[] = [];
  const stack: { start: number; hit: boolean }[] = [];
  for (const o of ops) {
    if (o.op === "BDC" || o.op === "BMC") stack.push({ start: o.start, hit: match(o) });
    else if (o.op === "EMC") {
      const s = stack.pop();
      if (s?.hit && !stack.some((x) => x.hit)) out.push([s.start, o.end]);
    }
  }
  return out;
}

/** Byte ranges of BT ... ET text objects that show text matching `match`. */
export function textBlocks(ops: Op[], match: (text: string) => boolean): Range[] {
  const out: Range[] = [];
  let start = -1;
  let hit = false;
  for (const o of ops) {
    if (o.op === "BT") (start = o.start), (hit = false);
    else if (o.op === "ET") {
      if (start >= 0 && hit) out.push([start, o.end]);
      start = -1;
    } else if (start >= 0) {
      const sb = shownBytes(o);
      if (sb && match(bytesText(sb))) hit = true;
    }
  }
  return out;
}

/** Byte ranges of `/Name Do` operators for the given XObject names. */
export function doOps(ops: Op[], names: Set<string>): Range[] {
  return ops.filter((o) => o.op === "Do" && o.args[0]?.t === "name" && names.has(o.args[0].v)).map((o) => [o.start, o.end] as Range);
}

/** Remove byte ranges (overlaps merged), leaving a space where each was. */
export function cut(b: Uint8Array, ranges: Range[]): Uint8Array {
  if (!ranges.length) return b;
  const rs = [...ranges].sort((x, y) => x[0] - y[0]);
  const merged: Range[] = [];
  for (const r of rs) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  const parts: Uint8Array[] = [];
  let pos = 0;
  for (const [a, z] of merged) {
    parts.push(b.subarray(pos, a), Uint8Array.of(32));
    pos = z;
  }
  parts.push(b.subarray(pos));
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let k = 0;
  for (const p of parts) (out.set(p, k), (k += p.length));
  return out;
}
