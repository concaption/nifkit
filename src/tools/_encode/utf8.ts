// UTF-8 analysis: per-character byte breakdown, and a validating decoder that explains every bad sequence.

export type CharRow = { ch: string; cp: number; offset: number; utf8: number[]; utf16: number[] };

export function analyse(s: string, limit = 5000): CharRow[] {
  const enc = new TextEncoder();
  const rows: CharRow[] = [];
  let offset = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    // Lone surrogates encode as U+FFFD (EF BF BD), the same as the browser does.
    const utf8 = [...enc.encode(ch)];
    if (rows.length < limit) rows.push({ ch, cp, offset, utf8, utf16: Array.from({ length: ch.length }, (_, i) => ch.charCodeAt(i)) });
    offset += utf8.length;
  }
  return rows;
}

export type ByteStyle = "hex" | "hex0x" | "escaped" | "percent" | "decimal" | "binary" | "carray";

export function formatBytes(b: number[], style: ByteStyle, upper: boolean): string {
  const h = (x: number) => {
    const s = x.toString(16).padStart(2, "0");
    return upper ? s.toUpperCase() : s;
  };
  switch (style) {
    case "hex":
      return b.map(h).join(" ");
    case "hex0x":
      return b.map((x) => "0x" + h(x)).join(" ");
    case "escaped":
      return b.map((x) => "\\x" + h(x)).join("");
    case "percent":
      return b.map((x) => "%" + h(x).toUpperCase()).join("");
    case "decimal":
      return b.join(" ");
    case "binary":
      return b.map((x) => x.toString(2).padStart(8, "0")).join(" ");
    case "carray": {
      const lines: string[] = [];
      for (let i = 0; i < b.length; i += 12) lines.push("  " + b.slice(i, i + 12).map((x) => "0x" + h(x)).join(", "));
      return `const unsigned char data[${b.length}] = {\n${lines.join(",\n")}\n};`;
    }
  }
}

export type InputStyle = "auto" | "hex" | "decimal" | "binary" | "percent";

/** Parse bytes typed in any common notation. Throws "bad-byte" with the offending token in `cause`. */
export function parseBytes(src: string, style: InputStyle): number[] {
  let s = src.trim();
  if (!s) return [];
  let kind = style;
  if (kind === "auto") {
    if (/%[0-9a-f]{2}/i.test(s)) kind = "percent";
    else if (/^[01]{8}(\s+[01]{8})*$/.test(s)) kind = "binary";
    else if (/^\d+([\s,]+\d+)*$/.test(s) && s.split(/[\s,]+/).some((x) => x.length === 3)) kind = "decimal";
    else kind = "hex";
  }
  if (kind === "percent") {
    const out: number[] = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "%" && /^[0-9a-f]{2}$/i.test(s.slice(i + 1, i + 3))) {
        out.push(parseInt(s.slice(i + 1, i + 3), 16));
        i += 2;
      } else out.push(...new TextEncoder().encode(s[i] === "+" ? " " : s[i]));
    }
    return out;
  }
  if (kind === "binary") {
    const toks = s.split(/[\s,]+/).filter(Boolean);
    return toks.map((x) => {
      if (!/^[01]{1,8}$/.test(x)) throw new Error("bad-byte", { cause: x });
      return parseInt(x, 2);
    });
  }
  if (kind === "decimal") {
    return s
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((x) => {
        const n = Number(x);
        if (!/^\d+$/.test(x) || n > 255) throw new Error("bad-byte", { cause: x });
        return n;
      });
  }
  // hex: "e2 82 ac", "E282AC", "0xe2,0x82", "\xe2\x82"
  s = s.replace(/\{|\}|;/g, " ");
  const toks = s.split(/[\s,:]+|(?=\\x)|(?=0x)/i).filter(Boolean);
  const out: number[] = [];
  for (let tok of toks) {
    tok = tok.replace(/^(0x|\\x)/i, "");
    if (!/^[0-9a-f]+$/i.test(tok)) throw new Error("bad-byte", { cause: tok });
    if (tok.length % 2) {
      if (tok.length === 1) {
        out.push(parseInt(tok, 16));
        continue;
      }
      throw new Error("bad-byte", { cause: tok });
    }
    for (let i = 0; i < tok.length; i += 2) out.push(parseInt(tok.slice(i, i + 2), 16));
  }
  return out;
}

export type Problem = "continuation" | "lead" | "truncated" | "overlong" | "surrogate" | "toolarge";
export type Seq = { offset: number; bytes: number[]; cp: number | null; problem: Problem | null };

/** Decode UTF-8 byte by byte, recording each sequence and why a bad one is bad (WHATWG replacement behaviour). */
export function decodeUtf8(b: number[]): { seqs: Seq[]; text: string } {
  const seqs: Seq[] = [];
  let i = 0;
  while (i < b.length) {
    const x = b[i];
    if (x < 0x80) {
      seqs.push({ offset: i, bytes: [x], cp: x, problem: null });
      i++;
      continue;
    }
    let need = 0;
    let cp = 0;
    let min = 0;
    if (x >= 0xc2 && x <= 0xdf) (need = 1), (cp = x & 0x1f), (min = 0x80);
    else if (x >= 0xe0 && x <= 0xef) (need = 2), (cp = x & 0x0f), (min = 0x800);
    else if (x >= 0xf0 && x <= 0xf4) (need = 3), (cp = x & 0x07), (min = 0x10000);
    else {
      seqs.push({ offset: i, bytes: [x], cp: null, problem: x >= 0x80 && x <= 0xbf ? "continuation" : x === 0xc0 || x === 0xc1 ? "overlong" : "lead" });
      i++;
      continue;
    }
    const start = i;
    i++;
    let bad: Problem | null = null;
    for (let k = 0; k < need; k++) {
      const y = b[i];
      if (y === undefined || y < 0x80 || y > 0xbf) {
        bad = "truncated";
        break;
      }
      // Second-byte restrictions catch overlongs, surrogates and > U+10FFFF early, like browsers do.
      if (k === 0) {
        if (x === 0xe0 && y < 0xa0) bad = "overlong";
        else if (x === 0xed && y > 0x9f) bad = "surrogate";
        else if (x === 0xf0 && y < 0x90) bad = "overlong";
        else if (x === 0xf4 && y > 0x8f) bad = "toolarge";
        if (bad) break;
      }
      cp = (cp << 6) | (y & 0x3f);
      i++;
    }
    if (bad) {
      // Like browsers (WHATWG), only the bytes before the offending one form the bad sequence; that byte is read again.
      seqs.push({ offset: start, bytes: b.slice(start, i), cp: null, problem: bad });
      continue;
    }
    seqs.push({ offset: start, bytes: b.slice(start, i), cp: cp >= min ? cp : null, problem: cp >= min ? null : "overlong" });
  }
  const text = seqs.map((s) => (s.cp === null ? "\uFFFD" : String.fromCodePoint(s.cp))).join("");
  return { seqs, text };
}
