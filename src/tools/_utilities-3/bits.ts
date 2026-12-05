// Fixed-width integer helpers on BigInt.

export type Width = 8 | 16 | 32 | 64;

export const mask = (w: Width) => (1n << BigInt(w)) - 1n;
export const toU = (v: bigint, w: Width) => v & mask(w);
export const toS = (v: bigint, w: Width) => {
  const u = toU(v, w);
  return u >= 1n << BigInt(w - 1) ? u - (1n << BigInt(w)) : u;
};

/** Parses 0x / 0b / 0o prefixes, underscores, a sign, or a plain decimal. */
export function parseInt2(raw: string): bigint | null {
  let s = raw.trim().replace(/[_\s]/g, "");
  if (!s) return null;
  let neg = false;
  if (s[0] === "-" || s[0] === "+") {
    neg = s[0] === "-";
    s = s.slice(1);
  }
  let v: bigint;
  try {
    if (/^0x[0-9a-f]+$/i.test(s)) v = BigInt(s);
    else if (/^0b[01]+$/i.test(s)) v = BigInt(s);
    else if (/^0o[0-7]+$/i.test(s)) v = BigInt(s);
    else if (/^[0-9a-f]+h$/i.test(s)) v = BigInt("0x" + s.slice(0, -1));
    else if (/^\d+$/.test(s)) v = BigInt(s);
    else return null;
  } catch {
    return null;
  }
  return neg ? -v : v;
}

export function group(s: string, n: number, sep = " ") {
  const out: string[] = [];
  for (let i = s.length; i > 0; i -= n) out.unshift(s.slice(Math.max(0, i - n), i));
  return out.join(sep);
}

export const bin = (v: bigint, w: Width) => toU(v, w).toString(2).padStart(w, "0");
export const hex = (v: bigint, w: Width) => toU(v, w).toString(16).toUpperCase().padStart(w / 4, "0");
export const oct = (v: bigint, w: Width) => toU(v, w).toString(8);

export function popcount(v: bigint, w: Width) {
  let n = 0;
  for (const ch of bin(v, w)) if (ch === "1") n++;
  return n;
}

export function byteSwap(v: bigint, w: Width) {
  if (w === 8) return toU(v, w);
  const h = hex(v, w);
  return BigInt("0x" + (h.match(/../g) ?? []).reverse().join(""));
}

// ---- Expression evaluator: | ^ & << >> >>> + - * / % ~ ! ( ) with A and B -----------------

type Tok = { t: "num"; v: bigint } | { t: "op"; v: string } | { t: "id"; v: string };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s*(0x[0-9a-f_]+|0b[01_]+|0o[0-7_]+|\d[\d_]*|>>>|<<|>>|\*\*|[A-Za-z]+|[|^&+\-*/%~()])/giy;
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(src))) {
    last = re.lastIndex;
    const x = m[1];
    if (/^[0-9]/.test(x)) out.push({ t: "num", v: BigInt(x.replace(/_/g, "")) });
    else if (/^[A-Za-z]+$/.test(x)) out.push({ t: "id", v: x.toUpperCase() });
    else out.push({ t: "op", v: x });
  }
  if (src.slice(last).trim()) throw new Error(`Unexpected "${src.slice(last).trim()[0]}"`);
  return out;
}

const BIN: Record<string, number> = { "|": 1, "^": 2, "&": 3, "<<": 4, ">>": 4, ">>>": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };

export function evaluate(src: string, vars: Record<string, bigint>, w: Width, signed: boolean): bigint {
  const toks = lex(src);
  let i = 0;
  const norm = (v: bigint) => (signed ? toS(v, w) : toU(v, w));
  const primary = (): bigint => {
    const tk = toks[i++];
    if (!tk) throw new Error("Unexpected end");
    if (tk.t === "num") return norm(tk.v);
    if (tk.t === "id") {
      if (!(tk.v in vars)) throw new Error(`Unknown name ${tk.v}`);
      return norm(vars[tk.v]);
    }
    if (tk.v === "(") {
      const v = expr(0);
      if (toks[i++]?.v !== ")") throw new Error("Missing )");
      return v;
    }
    if (tk.v === "~") return norm(~primary());
    if (tk.v === "-") return norm(-primary());
    if (tk.v === "+") return primary();
    throw new Error(`Unexpected "${tk.v}"`);
  };
  const expr = (min: number): bigint => {
    let left = primary();
    for (;;) {
      const tk = toks[i];
      if (!tk || tk.t !== "op" || !(tk.v in BIN) || BIN[tk.v] < min) break;
      i++;
      const right = expr(BIN[tk.v] + 1);
      const sh = BigInt(Number(toU(right, w)) % w);
      switch (tk.v) {
        case "|": left = norm(left | right); break;
        case "^": left = norm(left ^ right); break;
        case "&": left = norm(left & right); break;
        case "<<": left = norm(left << sh); break;
        case ">>": left = norm((signed ? toS(left, w) : toU(left, w)) >> sh); break;
        case ">>>": left = norm(toU(left, w) >> sh); break;
        case "+": left = norm(left + right); break;
        case "-": left = norm(left - right); break;
        case "*": left = norm(left * right); break;
        case "/": if (right === 0n) throw new Error("Division by zero"); left = norm(left / right); break;
        case "%": if (right === 0n) throw new Error("Division by zero"); left = norm(left % right); break;
      }
    }
    return left;
  };
  const v = expr(0);
  if (i < toks.length) throw new Error(`Unexpected "${(toks[i] as { v: unknown }).v}"`);
  return v;
}
