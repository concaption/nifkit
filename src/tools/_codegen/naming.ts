// Identifier helpers shared by every code generator: split any key into words, recase it,
// singularize array names and keep the result a legal, non-reserved identifier per language.

/** Split "userID", "first_name", "post-code", "2fa enabled" into lowercase words. */
export function words(s: string): string[] {
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

const cap = (w: string) => (w ? w[0].toUpperCase() + w.slice(1) : w);

export function pascal(s: string) {
  return words(s).map(cap).join("");
}
export function camel(s: string) {
  const w = words(s);
  return w.length ? w[0] + w.slice(1).map(cap).join("") : "";
}
export function snake(s: string) {
  return words(s).join("_");
}
export function screaming(s: string) {
  return snake(s).toUpperCase();
}
export function kebab(s: string) {
  return words(s).join("-");
}

export type Case = "pascal" | "camel" | "snake" | "screaming" | "kebab" | "keep";
export function recase(s: string, c: Case) {
  switch (c) {
    case "pascal":
      return pascal(s);
    case "camel":
      return camel(s);
    case "snake":
      return snake(s);
    case "screaming":
      return screaming(s);
    case "kebab":
      return kebab(s);
    default:
      return s;
  }
}

const IRREGULAR: Record<string, string> = {
  people: "person",
  men: "man",
  women: "woman",
  children: "child",
  feet: "foot",
  teeth: "tooth",
  mice: "mouse",
  geese: "goose",
  data: "datum",
  criteria: "criterion",
  indices: "index",
  matrices: "matrix",
  vertices: "vertex",
  analyses: "analysis",
};
const UNCOUNTABLE = new Set(["series", "species", "news", "info", "information", "metadata", "status", "address", "access", "settings", "data"]);

/** PascalCase singular of the last word, for naming array item types ("user_addresses" -> "UserAddress"). */
export function singularPascal(s: string) {
  const p = pascal(s);
  if (!p) return p;
  const m = /^(.*?)([A-Z][a-z0-9]*)$/.exec(p);
  if (!m) return p;
  const [, head, last] = m;
  const lower = last.toLowerCase();
  if (UNCOUNTABLE.has(lower)) return p;
  let out: string | null = null;
  if (IRREGULAR[lower]) out = IRREGULAR[lower];
  else if (/[^aeiou]ies$/.test(lower)) out = lower.slice(0, -3) + "y";
  else if (/(ss|sh|ch|x|z)es$/.test(lower)) out = lower.slice(0, -2);
  else if (/[^s]s$/.test(lower) && lower.length > 2 && !/(us|is|os)$/.test(lower)) out = lower.slice(0, -1);
  return out ? head + cap(out) : p;
}

export const RESERVED: Record<string, string[]> = {
  ts: "break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with".split(" "),
  java: "abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null record var yield".split(" "),
  python: "False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "),
  go: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var".split(" "),
  csharp: "abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while".split(" "),
  kotlin: "as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while".split(" "),
  swift: "associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while as Any catch false is nil super self Self throw throws true try Type".split(" "),
  rust: "as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while abstract become box do final macro override priv typeof unsized virtual yield try".split(" "),
  dart: "abstract as assert async await break case catch class const continue covariant default deferred do dynamic else enum export extends extension external factory false final finally for Function get hide if implements import in interface is late library mixin new null on operator part required rethrow return set show static super switch sync this throw true try typedef var void while with yield".split(" "),
  php: "abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile eval exit extends final finally fn for foreach function global goto if implements include instanceof insteadof interface isset list match namespace new or print private protected public readonly require return static switch throw trait try unset use var while xor".split(" "),
};

/**
 * Make `name` a legal identifier: fall back when empty, prefix a leading digit, and escape reserved words
 * with the language's own mechanism (backticks, r#, @) or a trailing underscore.
 */
export function safeIdent(name: string, lang: keyof typeof RESERVED, fallback = "field") {
  let n = name.replace(/[^A-Za-z0-9_]/g, "");
  if (!n) n = fallback;
  if (/^[0-9]/.test(n)) n = (lang === "go" || lang === "csharp" ? "N" : "_") + n;
  if (RESERVED[lang].includes(n)) {
    switch (lang) {
      case "kotlin":
      case "swift":
        return "`" + n + "`";
      case "rust":
        return n === "self" || n === "Self" || n === "super" || n === "crate" ? n + "_" : "r#" + n;
      case "csharp":
        return "@" + n;
      default:
        return n + "_";
    }
  }
  return n;
}

/** Pick a name not in `used`, appending 2, 3, ... */
export function unique(name: string, used: Set<string>) {
  let n = name;
  let i = 2;
  while (used.has(n)) n = name + i++;
  used.add(n);
  return n;
}

/** Quote a string literal for C-family languages. */
export function quote(s: string, q = '"') {
  return q + s.replace(/\\/g, "\\\\").replace(new RegExp(q, "g"), "\\" + q).replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t") + q;
}
