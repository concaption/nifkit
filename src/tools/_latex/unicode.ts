// LaTeX math <-> Unicode plain text. latexToUnicode turns \alpha^2 + \frac{1}{2} into "α² + ½" for posts and chats
// where LaTeX does not render; unicodeToLatex goes the other way (math or text mode).
import { SYMBOLS } from "./symbols";

const SUP_FROM = "0123456789+-−=()abcdefghijklmnoprstuvwxyzABDEGHIJKLMNOPRTUVWβγδθιφχ";
const SUP_TO = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂᵝᵞᵟᶿᶥᵠᵡ";
const SUB_FROM = "0123456789+-−=()aehijklmnoprstuvxβγρφχ";
const SUB_TO = "₀₁₂₃₄₅₆₇₈₉₊₋₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓᵦᵧᵨᵩᵪ";
const zip = (a: string, b: string) => {
  const A = [...a], B = [...b];
  return new Map(A.map((c, i) => [c, B[i]]));
};
const SUP = zip(SUP_FROM, SUP_TO);
const SUB = zip(SUB_FROM, SUB_TO);
const UNSUP = new Map([...SUP].filter(([k]) => k !== "−").map(([k, v]) => [v, k]));
const UNSUB = new Map([...SUB].filter(([k]) => k !== "−").map(([k, v]) => [v, k]));

const FRACTIONS: Record<string, string> = { "1/2": "½", "1/3": "⅓", "2/3": "⅔", "1/4": "¼", "3/4": "¾", "1/5": "⅕", "2/5": "⅖", "3/5": "⅗", "4/5": "⅘", "1/6": "⅙", "5/6": "⅚", "1/7": "⅐", "1/8": "⅛", "3/8": "⅜", "5/8": "⅝", "7/8": "⅞", "1/9": "⅑", "1/10": "⅒" };
const UNFRACTION = new Map(Object.entries(FRACTIONS).map(([k, v]) => [v, k.split("/")]));

// Mathematical alphanumeric blocks: [capital A, small a, digit 0] code points, plus letterlike exceptions.
type Font = "bb" | "cal" | "frak" | "bf" | "it" | "sf" | "tt" | "bfit";
const BASE: Record<Font, [number, number, number | null]> = {
  bf: [0x1d400, 0x1d41a, 0x1d7ce],
  it: [0x1d434, 0x1d44e, null],
  bfit: [0x1d468, 0x1d482, null],
  cal: [0x1d49c, 0x1d4b6, null],
  frak: [0x1d504, 0x1d51e, null],
  bb: [0x1d538, 0x1d552, 0x1d7d8],
  sf: [0x1d5a0, 0x1d5ba, 0x1d7e2],
  tt: [0x1d670, 0x1d68a, 0x1d7f6],
};
const HOLES: Partial<Record<Font, Record<string, string>>> = {
  it: { h: "ℎ" },
  cal: { B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ", e: "ℯ", g: "ℊ", o: "ℴ" },
  frak: { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" },
  bb: { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" },
};
const FONT_CMD: Record<string, Font | "rm"> = {
  mathbb: "bb", mathcal: "cal", mathscr: "cal", mathfrak: "frak", mathbf: "bf", boldsymbol: "bf", bm: "bf", mathit: "it", mathsf: "sf", mathtt: "tt",
  mathrm: "rm", text: "rm", textrm: "rm", textnormal: "rm", mbox: "rm", operatorname: "rm", textbf: "bf", textit: "it", textsf: "sf", texttt: "tt", emph: "it",
};
export function styleChar(ch: string, f: Font) {
  const hole = HOLES[f]?.[ch];
  if (hole) return hole;
  const [A, a, d] = BASE[f];
  const c = ch.codePointAt(0)!;
  if (c >= 65 && c <= 90) return String.fromCodePoint(A + c - 65);
  if (c >= 97 && c <= 122) return String.fromCodePoint(a + c - 97);
  if (d != null && c >= 48 && c <= 57) return String.fromCodePoint(d + c - 48);
  return ch;
}
// Reverse lookup for styled letters.
const UNSTYLE = new Map<string, [Font, string]>();
for (const f of Object.keys(BASE) as Font[]) {
  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789") {
    const s = styleChar(ch, f);
    if (s !== ch && !UNSTYLE.has(s)) UNSTYLE.set(s, [f, ch]);
  }
}

const ACCENT: Record<string, string> = { bar: "̄", overline: "̅", hat: "̂", widehat: "̂", tilde: "̃", widetilde: "̃", dot: "̇", ddot: "̈", vec: "⃗", acute: "́", grave: "̀", check: "̌", breve: "̆", underline: "̲", mathring: "̊" };
export const OPS = new Set("sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth log ln lg exp lim liminf limsup sup inf max min arg det dim gcd hom ker deg Pr mod bmod".split(" "));
const SPACE: Record<string, string> = { ",": " ", ";": " ", ":": " ", ">": " ", "!": "", " ": " ", quad: " ", qquad: "  ", enspace: " ", thinspace: " ", "\\": "\n", newline: "\n", cr: "\n" };
const SKIP = new Set(["left", "right", "big", "Big", "bigg", "Bigg", "bigl", "bigr", "Bigl", "Bigr", "biggl", "biggr", "Biggl", "Biggr", "middle", "displaystyle", "textstyle", "scriptstyle", "limits", "nolimits", "nonumber", "notag", "label", "tag", "hline", "centering", "begin", "end"]);

const CMD2CH = new Map<string, string>();
for (const s of SYMBOLS) if (s.cmd.startsWith("\\") && !CMD2CH.has(s.cmd)) CMD2CH.set(s.cmd, s.ch);

export type ToUnicodeOpts = { italic: boolean; fractions: "slash" | "unicode"; minus: boolean };

/** True when a converted fragment can stand without parentheses in a/b, ^x or √x. */
const atomic = (s: string) => [...s].length <= 1 || /^[\p{L}\p{N}.]+$/u.test(s);

export function latexToUnicode(src: string, o: ToUnicodeOpts): string {
  const clean = src.replace(/(^|[^\\])%[^\n]*/g, "$1");
  return conv(clean, null, o);
}

/** A tiny cursor over one string; arguments are read and converted recursively. */
class Reader {
  i = 0;
  constructor(readonly s: string) {}
  ws() {
    while (this.s[this.i] === " " || this.s[this.i] === "\n") this.i++;
  }
  /** Raw text of the next argument: a {group}, a \command or one character. */
  arg(): string {
    this.ws();
    const s = this.s;
    if (s[this.i] === "{") {
      let d = 0, j = this.i;
      for (; j < s.length; j++) {
        if (s[j] === "\\") {
          j++;
          continue;
        }
        if (s[j] === "{") d++;
        else if (s[j] === "}" && --d === 0) break;
      }
      const inner = s.slice(this.i + 1, j);
      this.i = j + 1;
      return inner;
    }
    if (s[this.i] === "\\") {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(this.i))!;
      this.i += m[0].length;
      return m[0];
    }
    return s[this.i++] ?? "";
  }
  opt(): string | null {
    this.ws();
    if (this.s[this.i] !== "[") return null;
    const j = this.s.indexOf("]", this.i);
    if (j < 0) return null;
    const v = this.s.slice(this.i + 1, j);
    this.i = j + 1;
    return v;
  }
}

const script = (map: Map<string, string>, mark: string, arg: string) => {
  const chars = [...arg];
  if (chars.length && chars.every((c) => map.has(c))) return chars.map((c) => map.get(c)).join("");
  return mark + (atomic(arg) ? arg : `(${arg})`);
};

function conv(src: string, font: Font | "rm" | null, o: ToUnicodeOpts): string {
  const r = new Reader(src);
  const s = src;
  const sub = (f: Font | "rm" | null = font) => conv(r.arg(), f, o);
  let out = "";
  while (r.i < s.length) {
    const ch = s[r.i];
    if (ch === "\\") {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(r.i));
      const name = m ? m[1] : "";
      r.i += m ? m[0].length : 1;
      if (name in SPACE) out += SPACE[name];
      else if (SKIP.has(name)) {
        if (name === "begin" || name === "end" || name === "label" || name === "tag") r.arg();
        else if ((name === "left" || name === "right" || name === "middle") && s[r.i] === ".") r.i++;
      } else if (name === "frac" || name === "dfrac" || name === "tfrac" || name === "cfrac") {
        const a = sub(), b = sub();
        const key = `${a}/${b}`;
        if (o.fractions === "unicode" && FRACTIONS[key]) out += FRACTIONS[key];
        else out += (atomic(a) ? a : `(${a})`) + "/" + (atomic(b) ? b : `(${b})`);
      } else if (name === "sqrt") {
        const n = r.opt();
        const x = sub();
        const root = n === "3" ? "∛" : n === "4" ? "∜" : n ? script(SUP, "^", conv(n, font, o)) + "√" : "√";
        out += root + (atomic(x) ? x : `(${x})`);
      } else if (name in FONT_CMD) out += sub(FONT_CMD[name]);
      else if (name in ACCENT) out += [...sub()].map((c) => c + ACCENT[name]).join("");
      else if (name === "not") {
        const x = sub();
        out += x === "=" ? "≠" : x === "∈" ? "∉" : x === "⊂" ? "⊄" : x + "̸";
      } else if (name === "binom") {
        const a = sub(), b = sub();
        out += `C(${a}, ${b})`;
      } else if (OPS.has(name)) out += name;
      else if (CMD2CH.has("\\" + name)) out += CMD2CH.get("\\" + name);
      else if (name.length === 1 && /[{}$%&#_^~ ]/.test(name)) out += name;
      else out += "\\" + name;
      continue;
    }
    if (ch === "^" || ch === "_") {
      r.i++;
      r.ws();
      if (s.startsWith("\\prime", r.i)) {
        r.i += 6;
        out += "′";
        continue;
      }
      const a = sub();
      out += ch === "^" ? script(SUP, "^", a) : script(SUB, "_", a);
      continue;
    }
    if (ch === "{") {
      out += sub();
      continue;
    }
    r.i++;
    if (ch === "}" || ch === "$") continue;
    if (ch === "&") continue;
    if (ch === "~") out += " ";
    else if (ch === "'" && font !== "rm") out += "′";
    else if (ch === "-" && o.minus && font !== "rm") out += "−";
    else if (ch === "*" && font !== "rm") out += "∗";
    else if (/[A-Za-z0-9]/.test(ch)) {
      if (font && font !== "rm") out += styleChar(ch, font);
      else if (!font && o.italic && /[A-Za-z]/.test(ch)) out += styleChar(ch, "it");
      else out += ch;
    } else out += ch;
  }
  return out;
}

export type ToLatexOpts = { mode: "math" | "text"; wrapMath: boolean };

const TEXT_ESC: Record<string, string> = { "#": "\\#", $: "\\$", "%": "\\%", "&": "\\&", _: "\\_", "{": "\\{", "}": "\\}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}", "\\": "\\textbackslash{}" };
const TEXT_CHARS: Record<string, string> = {
  "ß": "\\ss{}", "æ": "\\ae{}", "Æ": "\\AE{}", "œ": "\\oe{}", "Œ": "\\OE{}", "ø": "\\o{}", "Ø": "\\O{}", "ł": "\\l{}", "Ł": "\\L{}", "ı": "\\i{}", "đ": "\\dj{}", "þ": "\\th{}", "ð": "\\dh{}", "å": "\\aa{}", "Å": "\\AA{}",
  "“": "``", "”": "''", "‘": "`", "’": "'", "„": ",,", "«": "\\guillemotleft{}", "»": "\\guillemotright{}", "–": "--", "—": "---", "…": "\\ldots{}", " ": "~", "§": "\\S{}", "¶": "\\P{}", "©": "\\copyright{}", "£": "\\pounds{}", "†": "\\dag{}", "‡": "\\ddag{}", "¡": "!`", "¿": "?`",
};
const COMBINING: Record<string, string> = { "́": "'", "̀": "`", "̂": "^", "̈": '"', "̃": "~", "̄": "=", "̇": ".", "̌": "v", "̆": "u", "̋": "H", "̧": "c", "̨": "k", "̊": "r", "̣": "d", "̱": "b" };
const MATH_ACCENT: Record<string, string> = Object.fromEntries(Object.entries(ACCENT).filter(([k]) => !["overline", "widehat", "widetilde", "acute", "grave", "underline"].includes(k)).map(([k, v]) => [v, k]));
MATH_ACCENT["̅"] = "overline";

const CH2CMD = new Map<string, string>();
const TEXT_CH2CMD = new Map<string, string>();
for (const s of SYMBOLS) {
  if (!s.cmd.startsWith("\\") || s.cmd.includes("{") && s.cat !== "letter") continue;
  if (s.mode === "text") {
    if (!TEXT_CH2CMD.has(s.ch)) TEXT_CH2CMD.set(s.ch, s.cmd);
  } else if (!CH2CMD.has(s.ch) || (CH2CMD.get(s.ch)!.length > s.cmd.length && !s.pkg)) {
    if (!CH2CMD.has(s.ch)) CH2CMD.set(s.ch, s.cmd);
  }
}
// Unicode variants that people paste.
for (const [ch, cmd] of [["−", "-"], ["∗", "*"], ["′", "'"], ["″", "''"], ["·", "\\cdot"], ["ε", "\\varepsilon"], ["∅", "\\emptyset"], ["≔", "\\coloneqq"], ["√", "\\sqrt"], ["∛", "\\sqrt[3]"], ["∜", "\\sqrt[4]"], ["ℏ", "\\hbar"], ["⋯", "\\cdots"], ["…", "\\ldots"]] as const) CH2CMD.set(ch, cmd);

const FONT_NAME: Record<Font, string> = { bb: "mathbb", cal: "mathcal", frak: "mathfrak", bf: "mathbf", it: "mathit", sf: "mathsf", tt: "mathtt", bfit: "boldsymbol" };

/** Convert one math run (no text-mode escaping) to LaTeX. */
export function mathRun(text: string): string {
  const chars = [...text.normalize("NFC")];
  let out = "";
  const add = (piece: string) => {
    // A command followed by a letter needs a space.
    if (/\\[a-zA-Z]+$/.test(out) && /^[A-Za-z]/.test(piece)) out += " ";
    out += piece;
  };
  for (let n = 0; n < chars.length; n++) {
    const c = chars[n];
    if (UNSUP.has(c) || UNSUB.has(c)) {
      const map = UNSUP.has(c) ? UNSUP : UNSUB;
      let run = "";
      while (n < chars.length && map.has(chars[n])) run += map.get(chars[n++]);
      n--;
      add((map === UNSUP ? "^" : "_") + ([...run].length === 1 ? run : `{${run}}`));
      continue;
    }
    if (UNFRACTION.has(c)) {
      const [a, b] = UNFRACTION.get(c)!;
      add(`\\frac{${a}}{${b}}`);
      continue;
    }
    // Combining accents apply to the previous character.
    const next = chars[n + 1];
    if (next && MATH_ACCENT[next]) {
      add(`\\${MATH_ACCENT[next]}{${mathRun(c)}}`);
      n++;
      continue;
    }
    if (next === "̸") {
      const neg = CH2CMD.get(c) ?? c;
      add(`\\not${/^\\/.test(neg) ? neg : " " + neg}`);
      n++;
      continue;
    }
    const dec = c.normalize("NFD");
    if (!CH2CMD.has(c) && [...dec].length === 2 && MATH_ACCENT[[...dec][1]]) {
      add(`\\${MATH_ACCENT[[...dec][1]]}{${mathRun([...dec][0])}}`);
      continue;
    }
    const st = UNSTYLE.get(c);
    if (st) {
      let run = st[1];
      while (n + 1 < chars.length && UNSTYLE.get(chars[n + 1])?.[0] === st[0]) run += UNSTYLE.get(chars[++n])![1];
      add(st[0] === "it" ? run : `\\${FONT_NAME[st[0]]}{${run}}`);
      continue;
    }
    if (CH2CMD.has(c)) {
      const cmd = CH2CMD.get(c)!;
      add(cmd);
      // \sqrt applies to the following atom or parenthesised group.
      if (cmd.startsWith("\\sqrt")) {
        if (chars[n + 1] === "(") {
          let d = 0, j = n + 1;
          for (; j < chars.length; j++) {
            if (chars[j] === "(") d++;
            else if (chars[j] === ")" && --d === 0) break;
          }
          out += `{${mathRun(chars.slice(n + 2, j).join(""))}}`;
          n = j;
        } else if (n + 1 < chars.length) {
          let j = n + 1;
          while (j < chars.length && /[\p{L}\p{N}]/u.test(chars[j]) && !CH2CMD.has(chars[j])) j++;
          if (j === n + 1) j = n + 2;
          out += `{${mathRun(chars.slice(n + 1, j).join(""))}}`;
          n = j - 1;
        }
      }
      continue;
    }
    add(c);
  }
  return out;
}

const isMathChar = (c: string) => CH2CMD.has(c) && !/^[-*']$/.test(CH2CMD.get(c)!) || UNSUP.has(c) || UNSUB.has(c) || UNFRACTION.has(c) || UNSTYLE.has(c);

function textRun(src: string): string {
  const chars = [...src.normalize("NFD")];
  let out = "";
  for (let n = 0; n < chars.length; n++) {
    const c = chars[n];
    const nxt = chars[n + 1];
    if (nxt && COMBINING[nxt]) {
      const base = c === "i" ? "\\i" : c === "j" ? "\\j" : c;
      out += `\\${COMBINING[nxt]}{${base}}`;
      n++;
      continue;
    }
    const nfc = c.normalize("NFC");
    if (TEXT_ESC[nfc]) out += TEXT_ESC[nfc];
    else if (TEXT_CHARS[nfc]) out += TEXT_CHARS[nfc];
    else if (TEXT_CH2CMD.has(nfc)) out += TEXT_CH2CMD.get(nfc) + "{}";
    else out += nfc;
  }
  return out;
}

const hasMath = (tok: string) => [...tok].some((c) => !TEXT_CH2CMD.has(c) && !TEXT_CHARS[c] && isMathChar(c));

export function unicodeToLatex(src: string, o: ToLatexOpts): string {
  if (o.mode === "math") {
    const r = mathRun(src);
    return o.wrapMath ? `$${r}$` : r;
  }
  // Text mode: escape specials, accents via text commands, and wrap runs of math tokens (x² + y² ≤ r²) in $...$.
  const toks = src.split(/(\s+)/);
  const kind = toks.map((t) => (/^\s*$/.test(t) ? "space" : hasMath(t) ? "math" : /^[+\-=<>/*]$/.test(t) ? "op" : "text"));
  const near = (i: number, dir: number) => {
    for (let j = i + dir; j >= 0 && j < toks.length; j += dir) if (kind[j] !== "space") return kind[j] === "math";
    return false;
  };
  kind.forEach((k, i) => k === "op" && (kind[i] = near(i, -1) && near(i, 1) ? "math" : "text"));
  let out = "";
  for (let i = 0; i < toks.length; i++) {
    if (kind[i] !== "math") {
      out += kind[i] === "space" ? toks[i] : textRun(toks[i]);
      continue;
    }
    let run = toks[i];
    while (i + 2 < toks.length && kind[i + 1] === "space" && kind[i + 2] === "math" && !toks[i + 1].includes("\n")) {
      run += toks[i + 1] + toks[i + 2];
      i += 2;
    }
    // Leading and trailing punctuation stays in the text.
    const m = /^([("“‘]*)([\s\S]*?)([.,;:!?)”’"]*)$/u.exec(run)!;
    out += textRun(m[1]) + `$${mathRun(m[2])}$` + textRun(m[3]);
  }
  return out;
}
