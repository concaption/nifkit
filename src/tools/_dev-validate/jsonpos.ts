// Small strict JSON parser that remembers where each value sits, so a JSON Pointer can be mapped to a line.
import { lineColAt } from "./ui";

export class JsonPosError extends Error {
  constructor(
    msg: string,
    public offset: number,
  ) {
    super(msg);
  }
}

export type JsonPos = { value: unknown; offsets: Map<string, number> };

const esc = (k: string) => k.replace(/~/g, "~0").replace(/\//g, "~1");

export function parseJsonPos(text: string): JsonPos {
  let i = 0;
  const offsets = new Map<string, number>();
  const ws = () => {
    while (i < text.length && /[ \t\r\n﻿]/.test(text[i])) i++;
  };
  const fail = (m: string): never => {
    throw new JsonPosError(m, i);
  };
  const str = (): string => {
    const start = i;
    i++;
    let out = "";
    while (i < text.length) {
      const ch = text[i];
      if (ch === '"') {
        i++;
        return out;
      }
      if (ch === "\\") {
        const n = text[i + 1];
        const map: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
        if (n in map) {
          out += map[n];
          i += 2;
        } else if (n === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
          out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
          i += 6;
        } else fail("Bad escape in string");
      } else if (ch < " ") {
        fail("Control character in string (use \\n, \\t)");
      } else {
        out += ch;
        i++;
      }
    }
    i = start;
    return fail("Unterminated string");
  };
  const val = (ptr: string): unknown => {
    ws();
    if (!offsets.has(ptr)) offsets.set(ptr, i);
    const ch = text[i];
    if (ch === "{") {
      i++;
      const o: Record<string, unknown> = {};
      ws();
      if (text[i] === "}") {
        i++;
        return o;
      }
      for (;;) {
        ws();
        if (text[i] !== '"') fail(text[i] === "}" ? "Trailing comma before }" : "Expected a quoted key");
        const keyAt = i;
        const k = str();
        offsets.set(`${ptr}/${esc(k)}`, keyAt);
        ws();
        if (text[i] !== ":") fail("Expected : after key");
        i++;
        o[k] = val(`${ptr}/${esc(k)}`);
        offsets.set(`${ptr}/${esc(k)}`, keyAt);
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "}") {
          i++;
          return o;
        }
        fail("Expected , or }");
      }
    }
    if (ch === "[") {
      i++;
      const a: unknown[] = [];
      ws();
      if (text[i] === "]") {
        i++;
        return a;
      }
      for (;;) {
        ws();
        if (text[i] === "]") fail("Trailing comma before ]");
        a.push(val(`${ptr}/${a.length}`));
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "]") {
          i++;
          return a;
        }
        fail("Expected , or ]");
      }
    }
    if (ch === '"') return str();
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i, i + 400));
    if (m && m[0]) {
      i += m[0].length;
      return Number(m[0]);
    }
    for (const [w, v] of [
      ["true", true],
      ["false", false],
      ["null", null],
    ] as const) {
      if (text.startsWith(w, i)) {
        i += w.length;
        return v;
      }
    }
    return fail(i >= text.length ? "Unexpected end of input" : `Unexpected character ${JSON.stringify(ch)}`);
  };
  const value = val("");
  ws();
  if (i < text.length) fail("Unexpected content after the JSON value");
  return { value, offsets };
}

/** Line/col of the closest existing ancestor of `ptr`. */
export function locatePtr(text: string, p: JsonPos, ptr: string) {
  let cur = ptr;
  for (;;) {
    const off = p.offsets.get(cur);
    if (off != null) return lineColAt(text, off);
    if (!cur) return { line: 1, col: 1 };
    cur = cur.slice(0, cur.lastIndexOf("/"));
  }
}
