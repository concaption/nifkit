// Tiny syntax highlighter for code screenshots. Line-based tokens, good enough for display.
export type TokType = "plain" | "comment" | "string" | "number" | "keyword" | "func" | "type" | "punct" | "tag" | "attr" | "prop" | "const";
export type Tok = { t: TokType; v: string };

type Lang = {
  line?: string[];
  block?: [string, string][];
  str?: string[];
  kw?: string;
  consts?: string;
  ci?: boolean;
  types?: boolean;
  vars?: boolean; // $var (bash, php)
  hashComment?: boolean;
};

const JS_KW = "abstract as async await break case catch class const continue debugger default delete do else enum export extends finally for from function get if implements import in instanceof interface let new of package private protected public readonly return satisfies set static super switch this throw try type typeof var void while with yield declare namespace keyof";
export const LANGS: Record<string, Lang> = {
  javascript: { line: ["//"], block: [["/*", "*/"]], str: ['"', "'", "`"], kw: JS_KW, consts: "true false null undefined NaN Infinity", types: true },
  typescript: { line: ["//"], block: [["/*", "*/"]], str: ['"', "'", "`"], kw: JS_KW + " string number boolean any unknown never object", consts: "true false null undefined", types: true },
  python: { line: ["#"], str: ['"""', "'''", '"', "'"], kw: "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self print", consts: "True False None", types: true },
  css: { block: [["/*", "*/"]], str: ['"', "'"], kw: "@media @import @supports @keyframes @font-face @layer @container !important from to and not only screen" },
  html: {},
  json: { str: ['"'], consts: "true false null" },
  sql: { line: ["--"], block: [["/*", "*/"]], str: ["'", '"'], ci: true, kw: "select from where and or not insert into values update set delete create table alter drop index view join left right inner outer full on as group by order having limit offset distinct union all case when then else end primary key foreign references default null is in like between exists returning with asc desc count sum avg min max", consts: "true false" },
  bash: { line: ["#"], str: ['"', "'"], kw: "if then else elif fi for while do done case esac in function return export local echo cd ls sudo exit source set unset read printf grep sed awk cat curl git npm pnpm npx docker", vars: true },
  go: { line: ["//"], block: [["/*", "*/"]], str: ['"', "`", "'"], kw: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var string int int64 float64 bool error byte rune", consts: "true false nil iota", types: true },
  rust: { line: ["//"], block: [["/*", "*/"]], str: ['"'], kw: "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while i32 i64 u8 u32 u64 usize f64 bool str String Vec Option Result", consts: "true false None Some Ok Err", types: true },
  java: { line: ["//"], block: [["/*", "*/"]], str: ['"', "'"], kw: "abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long new package private protected public return short static super switch this throw throws try void volatile while var record", consts: "true false null", types: true },
  c: { line: ["//"], block: [["/*", "*/"]], str: ['"', "'"], kw: "auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while #include #define class public private protected namespace using template typename new delete virtual override std", consts: "true false NULL nullptr", types: true },
  csharp: { line: ["//"], block: [["/*", "*/"]], str: ['"', "'"], kw: "abstract as async await base bool break case catch class const continue decimal default do double else enum event explicit extern finally fixed float for foreach if implicit in int interface internal is lock long namespace new object operator out override params private protected public readonly ref return sealed short static string struct switch this throw try typeof uint using var virtual void while record get set", consts: "true false null", types: true },
  php: { line: ["//", "#"], block: [["/*", "*/"]], str: ['"', "'"], kw: "abstract and array as break case catch class const continue declare default do echo else elseif extends final finally fn for foreach function global if implements include interface namespace new or private protected public require return static switch throw trait try use var while yield match", consts: "true false null", vars: true, types: true },
  ruby: { line: ["#"], str: ['"', "'"], kw: "alias and begin break case class def defined do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield require attr_accessor puts", consts: "true false nil", types: true },
  yaml: { line: ["#"], str: ['"', "'"], consts: "true false null yes no on off" },
  plain: {},
};

const PUNCT = /^[{}()[\];,.:<>=+\-*/%!&|^~?@]+/;

function tokenizeHtml(line: string, state: { inComment: boolean }): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < line.length) {
    if (state.inComment) {
      const e = line.indexOf("-->", i);
      const j = e < 0 ? line.length : e + 3;
      out.push({ t: "comment", v: line.slice(i, j) });
      if (e >= 0) state.inComment = false;
      i = j;
      continue;
    }
    if (line.startsWith("<!--", i)) {
      state.inComment = true;
      continue;
    }
    const m = line.slice(i).match(/^<\/?[\w:-]+/);
    if (m) {
      out.push({ t: "punct", v: m[0].startsWith("</") ? "</" : "<" }, { t: "tag", v: m[0].replace(/^<\/?/, "") });
      i += m[0].length;
      // attributes until >
      while (i < line.length && line[i] !== ">") {
        const rest = line.slice(i);
        const a = rest.match(/^\s+/) || rest.match(/^[\w:@.-]+/) || rest.match(/^"[^"]*"?|^'[^']*'?/) || rest.match(/^\/?=?/);
        const v = a && a[0] ? a[0] : line[i];
        out.push({ t: /^["']/.test(v) ? "string" : /^[\w:@.-]+$/.test(v) ? "attr" : "punct", v });
        i += v.length;
      }
      if (line[i] === ">") out.push({ t: "punct", v: ">" }), i++;
      continue;
    }
    const txt = line.slice(i).match(/^[^<]+/);
    const v = txt ? txt[0] : line[i];
    out.push({ t: "plain", v });
    i += v.length;
  }
  return out;
}

/** Highlight a whole snippet; returns tokens per line. */
export function highlight(code: string, lang: string): Tok[][] {
  const lines = code.split("\n");
  if (lang === "html") {
    const st = { inComment: false };
    return lines.map((l) => tokenizeHtml(l, st));
  }
  const L = LANGS[lang] ?? LANGS.plain;
  const kw = new Set((L.kw ?? "").split(" ").filter(Boolean).map((k) => (L.ci ? k.toLowerCase() : k)));
  const consts = new Set((L.consts ?? "").split(" ").filter(Boolean));
  let block: string | null = null; // open block comment end marker
  let openStr: string | null = null; // multi-line string delimiter (``` / """ / `)
  return lines.map((line) => {
    const out: Tok[] = [];
    const push = (t: TokType, v: string) => {
      const last = out[out.length - 1];
      if (last && last.t === t) last.v += v;
      else out.push({ t, v });
    };
    let i = 0;
    while (i < line.length) {
      if (block) {
        const e = line.indexOf(block, i);
        const j = e < 0 ? line.length : e + block.length;
        push("comment", line.slice(i, j));
        if (e >= 0) block = null;
        i = j;
        continue;
      }
      if (openStr) {
        let j = i;
        while (j < line.length && !line.startsWith(openStr, j)) j += line[j] === "\\" ? 2 : 1;
        const end = j < line.length;
        push("string", line.slice(i, end ? j + openStr.length : line.length));
        i = end ? j + openStr.length : line.length;
        if (end) openStr = null;
        continue;
      }
      const rest = line.slice(i);
      const lc = L.line?.find((p) => rest.startsWith(p) && !(p === "#" && lang === "css"));
      if (lc) {
        push("comment", rest);
        break;
      }
      const bc = L.block?.find(([s]) => rest.startsWith(s));
      if (bc) {
        block = bc[1];
        push("comment", bc[0]);
        i += bc[0].length;
        continue;
      }
      const sq = L.str?.find((q) => rest.startsWith(q));
      if (sq) {
        let j = i + sq.length;
        while (j < line.length && !line.startsWith(sq, j)) j += line[j] === "\\" ? 2 : 1;
        if (j >= line.length && (sq.length === 3 || sq === "`")) {
          openStr = sq;
          push("string", rest);
          break;
        }
        push(lang === "json" && /^\s*:/.test(line.slice(j + sq.length)) ? "prop" : "string", line.slice(i, Math.min(line.length, j + sq.length)));
        i = j + sq.length;
        continue;
      }
      let m = rest.match(/^(#[0-9a-fA-F]{3,8}\b|0x[0-9a-fA-F]+|\d[\d_]*\.?\d*(?:e[+-]?\d+)?(?:px|rem|em|%|vh|vw|s|ms|deg|fr)?)/);
      if (m && !/[\w$]/.test(line[i - 1] ?? "")) {
        push("number", m[0]);
        i += m[0].length;
        continue;
      }
      if (L.vars && (m = rest.match(/^\$\{?[\w@#?*]+\}?/))) {
        push("const", m[0]);
        i += m[0].length;
        continue;
      }
      m = rest.match(/^[@#!]?[A-Za-z_$][\w$-]*/);
      if (m) {
        let w = m[0];
        if (lang !== "css" && lang !== "yaml" && w.includes("-")) w = w.split("-")[0] || w;
        const key = L.ci ? w.toLowerCase() : w;
        const after = line.slice(i + w.length);
        let ty: TokType = "plain";
        if (lang === "css") ty = kw.has(w) || w.startsWith("@") ? "keyword" : /^\s*:(?!:)/.test(after) && /^\s*[^{]*;?$/.test(after) && !/[{,]\s*$/.test(after) ? "prop" : /^\s*\(/.test(after) ? "func" : w.startsWith("#") || /^\./.test(line[i - 1] ?? "") ? "type" : "plain";
        else if (lang === "yaml") ty = /^\s*:/.test(after) ? "prop" : consts.has(w) ? "const" : "plain";
        else if (kw.has(key)) ty = "keyword";
        else if (consts.has(w)) ty = "const";
        else if (/^\s*\(/.test(after)) ty = "func";
        else if (L.types && /^[A-Z]/.test(w)) ty = "type";
        else if (lang === "bash" && out.every((x) => !x.v.trim())) ty = "func";
        push(ty, w);
        i += w.length;
        continue;
      }
      m = rest.match(PUNCT);
      if (m) {
        push("punct", m[0]);
        i += m[0].length;
        continue;
      }
      push("plain", line[i]);
      i++;
    }
    return out;
  });
}

/** Guess a language from content. */
export function guessLang(code: string): string {
  const s = code.trim();
  if (/^[[{]/.test(s) && (() => { try { JSON.parse(s); return true; } catch { return false; } })()) return "json";
  if (/^<(!doctype|[a-z]+)[\s>]/i.test(s)) return "html";
  if (/^\s*(select|insert|update|create|with)\s/i.test(s)) return "sql";
  if (/^(#!\/bin\/(ba)?sh|\$ |npm |pnpm |git |cd |curl )/m.test(s)) return "bash";
  if (/^\s*(def |import \w+$|from \w+ import|class \w+.*:$)/m.test(s)) return "python";
  if (/^\s*(fn |use |let mut |impl )/m.test(s)) return "rust";
  if (/^\s*(package |func )/m.test(s)) return "go";
  if (/<\?php/.test(s)) return "php";
  if (/^[.#@a-z][^{]*\{[^}]*:[^}]*;/im.test(s) && !/[=;]\s*$/m.test(s.split("{")[0])) return "css";
  if (/:\s*(string|number|boolean)\b|interface \w+|type \w+ =/.test(s)) return "typescript";
  return "javascript";
}
