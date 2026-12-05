// BibTeX parser, validator, cleaner and writer. Keeps values as written (minus the outer delimiters) so cleaning
// never loses LaTeX markup; only the options the user picks change anything.
export type Val = { v: string; bare: boolean }; // bare = number or macro (jan, a @string name, "a # b")
export type Entry = { type: string; key: string; fields: [string, Val][]; line: number };
export type Issue = { line: number; key?: string; msg: string; code: string; vars?: Record<string, string | number> };
export type Bib = { entries: Entry[]; strings: [string, Val][]; preambles: string[]; issues: Issue[] };

function lineAt(src: string, i: number) {
  let n = 1;
  for (let k = 0; k < i && k < src.length; k++) if (src.charCodeAt(k) === 10) n++;
  return n;
}

/** Parse BibTeX. Never throws; problems go to `issues`. */
export function parseBib(src: string): Bib {
  const out: Bib = { entries: [], strings: [], preambles: [], issues: [] };
  let i = 0;
  const n = src.length;
  const ws = () => {
    while (i < n && /\s/.test(src[i])) i++;
  };
  while (i < n) {
    const at = src.indexOf("@", i);
    if (at < 0) break;
    i = at + 1;
    const tm = /^[A-Za-z]+/.exec(src.slice(i, i + 40));
    if (!tm) continue;
    const type = tm[0].toLowerCase();
    i += tm[0].length;
    ws();
    const open = src[i];
    if (open !== "{" && open !== "(") {
      out.issues.push({ line: lineAt(src, at), msg: "", code: "noOpen", vars: { type } });
      continue;
    }
    const close = open === "{" ? "}" : ")";
    i++;
    const startLine = lineAt(src, at);
    if (type === "comment") {
      // Skip a balanced block.
      let d = 1;
      while (i < n && d) {
        if (src[i] === open) d++;
        else if (src[i] === close) d--;
        i++;
      }
      continue;
    }
    const readValue = (): Val | null => {
      const parts: string[] = [];
      let bare = false;
      for (;;) {
        ws();
        const ch = src[i];
        if (ch === "{") {
          let d = 0;
          const s = i;
          for (; i < n; i++) {
            if (src[i] === "\\") {
              i++;
              continue;
            }
            if (src[i] === "{") d++;
            else if (src[i] === "}" && --d === 0) break;
            // An unclosed brace must not swallow the next entry.
            else if (src[i] === "\n" && /^\s*@[A-Za-z]+\s*[{(]/.test(src.slice(i + 1, i + 60))) return null;
          }
          if (i >= n) return null;
          parts.push(src.slice(s + 1, i));
          i++;
        } else if (ch === '"') {
          const s = ++i;
          let d = 0;
          for (; i < n; i++) {
            if (src[i] === "\\") {
              i++;
              continue;
            }
            if (src[i] === "{") d++;
            else if (src[i] === "}") d--;
            else if (src[i] === '"' && d === 0) break;
          }
          if (i >= n) return null;
          parts.push(src.slice(s, i));
          i++;
        } else {
          const m = /^[^\s,#}){(="]+/.exec(src.slice(i, i + 200));
          if (!m) return parts.length ? { v: parts.join(""), bare } : null;
          parts.push(m[0]);
          bare = true;
          i += m[0].length;
        }
        ws();
        if (src[i] === "#") {
          i++;
          bare = true;
          continue;
        }
        break;
      }
      // A concatenation of quoted parts and macros is kept as written so nothing is lost.
      return { v: parts.length > 1 ? parts.join(" # ") : parts[0], bare: bare || parts.length > 1 };
    };
    if (type === "preamble") {
      const v = readValue();
      ws();
      if (src[i] === close) i++;
      if (v) out.preambles.push(v.v);
      continue;
    }
    if (type === "string") {
      ws();
      const nm = /^[^\s=]+/.exec(src.slice(i));
      if (!nm) continue;
      i += nm[0].length;
      ws();
      if (src[i] === "=") i++;
      const v = readValue();
      ws();
      if (src[i] === close) i++;
      if (v) out.strings.push([nm[0], v]);
      continue;
    }
    ws();
    const km = /^[^,\s}{)(]*/.exec(src.slice(i))!;
    const key = km[0];
    i += key.length;
    ws();
    const e: Entry = { type, key, fields: [], line: startLine };
    if (!key) out.issues.push({ line: startLine, msg: "", code: "noKey" });
    else if (/[^\w:.\-/+]/.test(key)) out.issues.push({ line: startLine, key, msg: "", code: "badKey" });
    if (src[i] === ",") i++;
    let broken = false;
    for (;;) {
      ws();
      if (i >= n) {
        broken = true;
        break;
      }
      if (src[i] === close) {
        i++;
        break;
      }
      if (src[i] === "@") {
        broken = true;
        break;
      }
      const fm = /^[A-Za-z][\w\-:.+]*/.exec(src.slice(i, i + 60));
      if (!fm) {
        broken = true;
        // Resync at the next line that looks like a field or the next entry.
        const nx = src.slice(i).search(/\n\s*([A-Za-z][\w-]*\s*=|@)/);
        if (nx < 0) {
          i = n;
          break;
        }
        i += nx + 1;
        continue;
      }
      const fname = fm[0].toLowerCase();
      i += fm[0].length;
      ws();
      if (src[i] !== "=") {
        out.issues.push({ line: lineAt(src, i), key, msg: "", code: "noEquals", vars: { field: fname } });
        broken = true;
        continue;
      }
      i++;
      const v = readValue();
      if (!v) {
        out.issues.push({ line: lineAt(src, i), key, msg: "", code: "badValue", vars: { field: fname } });
        broken = true;
        break;
      }
      if (e.fields.some(([f]) => f === fname)) out.issues.push({ line: lineAt(src, i), key, msg: "", code: "dupField", vars: { field: fname } });
      e.fields.push([fname, v]);
      ws();
      if (src[i] === ",") i++;
    }
    if (broken) out.issues.push({ line: startLine, key, msg: "", code: "unclosed" });
    out.entries.push(e);
  }
  // Duplicate keys and missing required fields.
  const seen = new Map<string, number>();
  for (const e of out.entries) {
    const k = e.key.toLowerCase();
    if (k && seen.has(k)) out.issues.push({ line: e.line, key: e.key, msg: "", code: "dupKey", vars: { first: seen.get(k)! } });
    else seen.set(k, e.line);
    for (const req of REQUIRED[e.type] ?? []) {
      const ok = req.split("|").some((r) => e.fields.some(([f, v]) => f === r && v.v.trim()));
      if (!ok) out.issues.push({ line: e.line, key: e.key, msg: "", code: "missing", vars: { field: req.replace("|", " / ") } });
    }
    if (!KNOWN_TYPES.has(e.type)) out.issues.push({ line: e.line, key: e.key, msg: "", code: "unknownType", vars: { type: e.type } });
  }
  return out;
}

const REQUIRED: Record<string, string[]> = {
  article: ["author", "title", "journal", "year|date"],
  book: ["author|editor", "title", "publisher", "year|date"],
  inproceedings: ["author", "title", "booktitle", "year|date"],
  conference: ["author", "title", "booktitle", "year|date"],
  incollection: ["author", "title", "booktitle", "publisher", "year|date"],
  inbook: ["author|editor", "title", "chapter|pages", "publisher", "year|date"],
  phdthesis: ["author", "title", "school|institution", "year|date"],
  mastersthesis: ["author", "title", "school|institution", "year|date"],
  techreport: ["author", "title", "institution", "year|date"],
  misc: [],
  online: ["title", "url"],
  unpublished: ["author", "title", "note"],
  manual: ["title"],
  booklet: ["title"],
  proceedings: ["title", "year|date"],
};
const KNOWN_TYPES = new Set([...Object.keys(REQUIRED), "electronic", "www", "software", "dataset", "patent", "report", "thesis", "collection", "periodical", "standard", "webpage"]);

// ---------- cleaning ----------

export type Protect = "none" | "acronyms" | "capitals";
export type SortBy = "none" | "key" | "author" | "year" | "type";
export type CleanOpts = {
  sort: SortBy;
  dedupe: boolean;
  normalizeKeys: boolean;
  protect: Protect;
  dropEmpty: boolean;
  dropFields: string[];
  pagesDash: boolean;
  monthMacros: boolean;
  doiBare: boolean;
  fieldOrder: boolean;
  align: boolean;
  indent: string;
};

const ORDER = ["author", "editor", "title", "subtitle", "journal", "journaltitle", "booktitle", "series", "volume", "number", "issue", "pages", "chapter", "edition", "publisher", "organization", "institution", "school", "address", "location", "month", "year", "date", "note", "isbn", "issn", "doi", "url", "urldate", "eprint", "archiveprefix", "primaryclass", "keywords", "abstract"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const STOP = new Set(["a", "an", "the", "of", "on", "in", "for", "and", "to", "with", "at", "by", "from", "via", "is", "are", "towards", "toward", "using"]);

const get = (e: Entry, f: string) => e.fields.find(([k]) => k === f)?.[1].v ?? "";

/** Plain text of a BibTeX value: drop braces and simple accent commands. */
export function plain(s: string) {
  return s
    .replace(/\\[a-zA-Z]+\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\['`^"~=.uvHcdbkr]\{?([a-zA-Z])\}?/g, "$1")
    .replace(/\\([&%$#_])/g, "$1")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstAuthorLast(e: Entry) {
  const a = get(e, "author") || get(e, "editor");
  const first = a.split(/\s+and\s+/i)[0] ?? "";
  const last = first.includes(",") ? first.split(",")[0] : first.trim().split(/\s+/).pop() ?? "";
  return plain(last)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z]/g, "")
    .toLowerCase();
}

export function yearOf(e: Entry) {
  return (get(e, "year") || get(e, "date")).match(/\d{4}/)?.[0] ?? "";
}

function titleWord(e: Entry) {
  const words = plain(get(e, "title"))
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w));
  return words[0] ?? "";
}

export function makeKey(e: Entry) {
  return (firstAuthorLast(e) || "anon") + (yearOf(e) || "nd") + titleWord(e);
}

const normTitle = (e: Entry) => plain(get(e, "title")).toLowerCase().replace(/[^a-z0-9]+/g, "");
const normDoi = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/^doi:\s*/, "");

/** Brace-protect capitals in a title so bibliography styles do not lowercase them. */
export function protectTitle(t: string, mode: Protect) {
  if (mode === "none") return t;
  // Leave anything already inside braces or math alone; work word by word at depth 0.
  let out = "", depth = 0, word = "", math = false, first = true;
  const flush = () => {
    if (!word) return;
    const letters = word.replace(/[^A-Za-z]/g, "");
    const acronym = /[A-Z].*[A-Z]/.test(letters) || /[a-z][A-Z]/.test(letters) || /[A-Za-z]\d|\d[A-Za-z]/.test(word);
    const cap = /^[A-Z]/.test(letters) && !first;
    if (letters && (acronym || (mode === "capitals" && cap))) out += `{${word}}`;
    else out += word;
    if (letters) first = false;
    word = "";
  };
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (depth === 0 && !math && ch === "\\") {
      // A command at top level: copy it verbatim with its argument.
      flush();
      const m = /^\\[a-zA-Z]+\s*(\{[^{}]*\})?|^\\./.exec(t.slice(i))!;
      out += m[0];
      i += m[0].length - 1;
      continue;
    }
    if (ch === "$") {
      flush();
      math = !math;
      out += ch;
      continue;
    }
    if (math) {
      out += ch;
      continue;
    }
    if (ch === "{") {
      flush();
      depth++;
      out += ch;
      continue;
    }
    if (ch === "}") {
      depth--;
      out += ch;
      if (depth === 0) first = false;
      continue;
    }
    if (depth > 0) {
      out += ch;
      continue;
    }
    if (/[\s:;,.!?()/]/.test(ch)) {
      flush();
      out += ch;
      continue;
    }
    word += ch;
  }
  flush();
  return out;
}

export type CleanReport = { removedDuplicates: { kept: string; dropped: string }[]; renamed: [string, string][] };

export function cleanBib(bib: Bib, o: CleanOpts): { entries: Entry[]; report: CleanReport } {
  const report: CleanReport = { removedDuplicates: [], renamed: [] };
  let entries = bib.entries.map((e) => ({ ...e, fields: e.fields.map(([k, v]) => [k, { ...v }] as [string, Val]) }));
  const drop = new Set(o.dropFields.map((f) => f.toLowerCase()));
  for (const e of entries) {
    e.fields = e.fields.filter(([k, v]) => !drop.has(k) && !(o.dropEmpty && !v.v.trim()));
    for (const f of e.fields) {
      const [k, v] = f;
      if (k === "title" || k === "booktitle") v.v = v.bare ? v.v : protectTitle(v.v, k === "title" ? o.protect : o.protect === "capitals" ? "acronyms" : o.protect);
      if (o.pagesDash && k === "pages" && !v.bare) v.v = v.v.replace(/\s*(?:-{1,3}|–|—)\s*/g, "--");
      if (o.pagesDash && k === "pages" && v.bare && /^\d+-\d+$/.test(v.v)) Object.assign(v, { v: v.v.replace("-", "--"), bare: false });
      if (o.monthMacros && k === "month") {
        const m = v.v.trim().toLowerCase();
        const idx = /^\d{1,2}$/.test(m) ? +m - 1 : MONTHS.findIndex((x) => m.startsWith(x));
        if (idx >= 0 && idx < 12) Object.assign(v, { v: MONTHS[idx], bare: true });
      }
      if (o.doiBare && k === "doi") v.v = normDoi(v.v);
      if (v.v.includes("\n") && !v.bare) v.v = v.v.replace(/\s*\n\s*/g, " ");
    }
    if (o.fieldOrder) {
      const rank = (k: string) => {
        const r = ORDER.indexOf(k);
        return r < 0 ? ORDER.length : r;
      };
      e.fields.sort((a, b) => rank(a[0]) - rank(b[0]));
    }
  }
  if (o.dedupe) {
    const keep: Entry[] = [];
    const byDoi = new Map<string, Entry>(), byTitle = new Map<string, Entry>();
    for (const e of entries) {
      const d = normDoi(get(e, "doi"));
      const tt = normTitle(e) + "|" + yearOf(e);
      const prev = (d && byDoi.get(d)) || (normTitle(e).length > 8 ? byTitle.get(tt) : undefined);
      if (prev) {
        // Merge fields the kept copy lacks.
        for (const f of e.fields) if (!prev.fields.some(([k]) => k === f[0])) prev.fields.push(f);
        report.removedDuplicates.push({ kept: prev.key, dropped: e.key });
        continue;
      }
      if (d) byDoi.set(d, e);
      if (normTitle(e).length > 8) byTitle.set(tt, e);
      keep.push(e);
    }
    entries = keep;
  }
  if (o.normalizeKeys) {
    const used = new Set<string>();
    for (const e of entries) {
      const base = makeKey(e);
      let k = base;
      for (let s = 0; used.has(k); s++) k = base + String.fromCharCode(97 + (s % 26)) + (s >= 26 ? Math.floor(s / 26) : "");
      used.add(k);
      if (k !== e.key) report.renamed.push([e.key, k]);
      e.key = k;
    }
  }
  const cmp: Record<SortBy, ((a: Entry, b: Entry) => number) | null> = {
    none: null,
    key: (a, b) => a.key.localeCompare(b.key),
    author: (a, b) => firstAuthorLast(a).localeCompare(firstAuthorLast(b)) || yearOf(a).localeCompare(yearOf(b)),
    year: (a, b) => yearOf(b).localeCompare(yearOf(a)) || firstAuthorLast(a).localeCompare(firstAuthorLast(b)),
    type: (a, b) => a.type.localeCompare(b.type) || a.key.localeCompare(b.key),
  };
  if (cmp[o.sort]) entries.sort(cmp[o.sort]!);
  return { entries, report };
}

export function writeBib(entries: Entry[], o: Pick<CleanOpts, "align" | "indent">, strings: [string, Val][] = [], preambles: string[] = []): string {
  const out: string[] = [];
  for (const p of preambles) out.push(`@preamble{ {${p}} }`);
  for (const [k, v] of strings) out.push(`@string{${k} = ${v.bare ? v.v : `{${v.v}}`}}`);
  for (const e of entries) {
    const w = o.align ? Math.max(0, ...e.fields.map(([k]) => k.length)) : 0;
    const lines = e.fields.map(([k, v]) => `${o.indent}${o.align ? k.padEnd(w) : k} = ${v.bare ? v.v : `{${v.v}}`}`);
    out.push(`@${e.type}{${e.key}${lines.length ? ",\n" + lines.join(",\n") : ""}\n}`);
  }
  return out.join("\n\n") + (out.length ? "\n" : "");
}
