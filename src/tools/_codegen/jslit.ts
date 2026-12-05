// A small, safe parser for JavaScript literal expressions: JSON plus unquoted keys, single quotes,
// template strings, comments, trailing commas, undefined, and a few calls (JSON.stringify(x),
// new Headers(x), new URLSearchParams(x), new FormData()). Nothing is ever evaluated.

export type Lit =
  | string
  | number
  | boolean
  | null
  | undefined
  | Lit[]
  | { [k: string]: Lit }
  | LitCall
  | LitIdent;
export type LitCall = { $call: string; args: Lit[] };
export type LitIdent = { $ident: string };

export const isCall = (v: unknown): v is LitCall => !!v && typeof v === "object" && "$call" in (v as object);
export const isIdent = (v: unknown): v is LitIdent => !!v && typeof v === "object" && "$ident" in (v as object);
export const isPlainObj = (v: unknown): v is { [k: string]: Lit } => !!v && typeof v === "object" && !Array.isArray(v) && !isCall(v) && !isIdent(v);

export class LitError extends Error {
  constructor(msg: string, public pos: number, public line: number, public col: number) {
    super(`${msg} (line ${line}, column ${col})`);
  }
}

export class LitParser {
  i = 0;
  /** Keep `...x` in objects as a "...x" key holding x (instead of failing). */
  allowSpread = false;
  constructor(public s: string) {}

  fail(msg: string, at = this.i): never {
    let line = 1;
    let last = -1;
    for (let k = 0; k < at && k < this.s.length; k++) if (this.s[k] === "\n") (line++, (last = k));
    throw new LitError(msg, at, line, at - last);
  }

  ws() {
    const s = this.s;
    for (;;) {
      while (this.i < s.length && /\s/.test(s[this.i])) this.i++;
      if (s.startsWith("//", this.i)) {
        const e = s.indexOf("\n", this.i);
        this.i = e < 0 ? s.length : e + 1;
      } else if (s.startsWith("/*", this.i)) {
        const e = s.indexOf("*/", this.i + 2);
        this.i = e < 0 ? s.length : e + 2;
      } else return;
    }
  }

  peek() {
    this.ws();
    return this.s[this.i];
  }

  eat(ch: string) {
    if (this.peek() !== ch) this.fail(`Expected "${ch}"`);
    this.i++;
  }

  string(): string {
    const q = this.s[this.i++];
    let out = "";
    for (;;) {
      if (this.i >= this.s.length) this.fail("Unterminated string");
      const ch = this.s[this.i++];
      if (ch === q) return out;
      if (q === "`" && ch === "$" && this.s[this.i] === "{") {
        // Keep ${expr} as written: we cannot evaluate it.
        let depth = 0;
        const start = this.i - 1;
        for (; this.i < this.s.length; this.i++) {
          if (this.s[this.i] === "{") depth++;
          else if (this.s[this.i] === "}" && --depth === 0) break;
        }
        this.i++;
        out += this.s.slice(start, this.i);
        continue;
      }
      if (ch === "\\") {
        const e = this.s[this.i++];
        const map: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "0": "\0" };
        if (e === "u") {
          if (this.s[this.i] === "{") {
            const end = this.s.indexOf("}", this.i);
            out += String.fromCodePoint(parseInt(this.s.slice(this.i + 1, end), 16));
            this.i = end + 1;
          } else {
            out += String.fromCharCode(parseInt(this.s.slice(this.i, this.i + 4), 16));
            this.i += 4;
          }
        } else if (e === "x") {
          out += String.fromCharCode(parseInt(this.s.slice(this.i, this.i + 2), 16));
          this.i += 2;
        } else if (e === "\n") {
          /* line continuation */
        } else out += map[e] ?? e;
        continue;
      }
      if (ch === "\n" && q !== "`") this.fail("Line break inside a string");
      out += ch;
    }
  }

  ident(): string {
    const m = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*/.exec(this.s.slice(this.i));
    if (!m) this.fail("Unexpected character");
    this.i += m[0].length;
    return m[0];
  }

  value(): Lit {
    const ch = this.peek();
    if (ch === undefined) this.fail("Unexpected end of input");
    if (ch === "{") return this.object();
    if (ch === "[") return this.array();
    if (ch === '"' || ch === "'" || ch === "`") return this.string();
    if (/[-+.0-9]/.test(ch)) {
      const m = /^[-+]?(0x[0-9a-f]+|0b[01]+|0o[0-7]+|(\d[\d_]*)?\.?\d[\d_]*(e[-+]?\d+)?|Infinity)n?/i.exec(this.s.slice(this.i));
      if (!m || !m[0]) this.fail("Bad number");
      this.i += m[0].length;
      return Number(m[0].replace(/_/g, "").replace(/n$/, ""));
    }
    let id = this.ident();
    if (id === "true") return true;
    if (id === "false") return false;
    if (id === "null") return null;
    if (id === "undefined") return undefined;
    if (id === "new") {
      this.ws();
      id = "new " + this.ident();
    }
    if (this.peek() === "(") {
      this.i++;
      const args: Lit[] = [];
      while (this.peek() !== ")") {
        args.push(this.value());
        if (this.peek() === ",") this.i++;
        else if (this.peek() !== ")") this.fail('Expected "," or ")"');
      }
      this.i++;
      return { $call: id, args };
    }
    return { $ident: id };
  }

  object(): { [k: string]: Lit } {
    this.eat("{");
    const o: { [k: string]: Lit } = {};
    while (this.peek() !== "}") {
      const ch = this.peek();
      if (this.s.startsWith("...", this.i)) {
        if (!this.allowSpread) this.fail("Spread syntax cannot be converted");
        this.i += 3;
        const start = this.i;
        const v = this.value();
        o["..." + this.s.slice(start, this.i).trim()] = v;
        if (this.peek() === ",") this.i++;
        continue;
      }
      let key: string;
      if (ch === '"' || ch === "'" || ch === "`") key = this.string();
      else if (ch === "[") this.fail("Computed keys cannot be converted");
      else if (/[0-9]/.test(ch)) key = String(this.value());
      else key = this.ident();
      if (this.peek() === ":") {
        this.i++;
        o[key] = this.value();
      } else o[key] = { $ident: key }; // shorthand { body }
      if (this.peek() === ",") this.i++;
      else if (this.peek() !== "}") this.fail('Expected "," or "}"');
    }
    this.i++;
    return o;
  }

  array(): Lit[] {
    this.eat("[");
    const a: Lit[] = [];
    while (this.peek() !== "]") {
      a.push(this.value());
      if (this.peek() === ",") this.i++;
      else if (this.peek() !== "]") this.fail('Expected "," or "]"');
    }
    this.i++;
    return a;
  }
}

/** JSON.parse first (fast, exact); fall back to the lenient literal parser for JS-style objects. */
export function parseLenientJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    const p = new LitParser(text.trim().replace(/^(export\s+default|module\.exports\s*=|(const|let|var)\s+[\w$]+\s*=)\s*/, "").replace(/;\s*$/, ""));
    try {
      const v = p.value();
      p.ws();
      if (p.i < p.s.length) p.fail("Unexpected text after the value");
      return toPlain(v);
    } catch (e2) {
      throw e2 instanceof LitError ? e2 : e;
    }
  }
}

/** Calls and identifiers become strings so the value is ordinary JSON data. */
function toPlain(v: Lit): unknown {
  if (Array.isArray(v)) return v.map(toPlain);
  if (isCall(v)) return v.$call + "(...)";
  if (isIdent(v)) return v.$ident;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toPlain(x)]));
  return v === undefined ? null : v;
}
