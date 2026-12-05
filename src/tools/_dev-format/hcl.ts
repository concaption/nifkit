// HCL / Terraform formatter in the style of `terraform fmt`: two-space indentation by nesting, normalized spacing
// outside strings, and "=" aligned across runs of attributes at the same level. Keeps the line structure, comments,
// heredoc bodies and block comments as written.

export type HclOptions = {
  indent: number;
  align: boolean;
  /** Collapse several blank lines into one. */
  collapseBlank: boolean;
};

type Line = { kind: "code"; text: string; depth: number; attr: boolean; opens: boolean } | { kind: "raw"; text: string } | { kind: "blank" };

/** Scan one code line: normalized text plus how it changes the bracket depth. */
function scanLine(src: string) {
  let out = "";
  let i = 0;
  let net = 0;
  let leadingClose = 0;
  let seenCode = false;
  let comment = "";
  let heredoc: { id: string; strip: boolean } | null = null;
  let blockComment = false;
  const n = src.length;
  const pushSpace = () => {
    if (out && !out.endsWith(" ") && !/[([]$/.test(out) && !out.endsWith("!")) out += " ";
  };
  let pendingSpace = false;
  const emit = (s: string) => {
    if (pendingSpace) {
      const last = out[out.length - 1];
      const tight = /[([]$/.test(out) || /^[)\],.]/.test(s) || (last === "." && /\w/.test(s[0] ?? "")) || (/\w/.test(last ?? "") && s === "[") || (/\w/.test(last ?? "") && s === "(");
      if (!tight) pushSpace();
      pendingSpace = false;
    }
    out += s;
  };
  while (i < n) {
    const ch = src[i];
    if (src.startsWith("/*", i)) {
      const end = src.indexOf("*/", i + 2);
      if (end < 0) {
        blockComment = true;
        comment = src.slice(i);
        break;
      }
      pushSpace();
      out += src.slice(i, end + 2);
      i = end + 2;
      continue;
    }
    if (ch === "#" || src.startsWith("//", i)) {
      comment = src.slice(i).trimEnd();
      break;
    }
    if (ch === " " || ch === "\t") {
      pendingSpace = true;
      i++;
      continue;
    }
    if (ch === '"') {
      // Quoted string with ${ } / %{ } templates that may hold nested strings.
      let j = i + 1;
      let depth = 0;
      while (j < n) {
        const c2 = src[j];
        if (c2 === "\\") {
          j += 2;
          continue;
        }
        if ((c2 === "$" || c2 === "%") && src[j + 1] === "{" && src[j - 1] !== c2) {
          depth++;
          j += 2;
          continue;
        }
        if (depth > 0) {
          if (c2 === "}") depth--;
          else if (c2 === '"') {
            // nested string inside a template
            j++;
            while (j < n && src[j] !== '"') j += src[j] === "\\" ? 2 : 1;
          }
          j++;
          continue;
        }
        if (c2 === '"') break;
        j++;
      }
      emit(src.slice(i, j + 1));
      seenCode = true;
      i = j + 1;
      continue;
    }
    const hd = /^<<(-?)([A-Za-z_][\w-]*)\s*$/.exec(src.slice(i));
    if (hd) {
      emit(src.slice(i).trimEnd());
      heredoc = { id: hd[2], strip: hd[1] === "-" };
      break;
    }
    if ("{[(".includes(ch)) {
      if (ch === "{" && out && !/[([{]$/.test(out)) pendingSpace = true;
      emit(ch);
      if (ch === "{") pendingSpace = true;
      net++;
      seenCode = true;
      i++;
      continue;
    }
    if ("}])".includes(ch)) {
      if (!seenCode) leadingClose++;
      net--;
      pendingSpace = pendingSpace && !/[([{]$/.test(out);
      if (ch === "}" && out && !/[{\s]$/.test(out) && /\S/.test(out)) pendingSpace = true;
      emit(ch);
      i++;
      continue;
    }
    if (ch === ",") {
      out = out.trimEnd() + ",";
      pendingSpace = true;
      i++;
      continue;
    }
    // Operators: = (assignment / comparison family), =>, ? :, arithmetic and logic.
    const op = /^(==|!=|<=|>=|=>|&&|\|\||=|\?|:|<|>|\+|\*|\/|%)/.exec(src.slice(i));
    if (op && op[1] === "*" && /[.[]$/.test(out)) {
      // splat: a.*.b, a[*].b
      out += "*";
      pendingSpace = false;
      i++;
      continue;
    }
    if (op && !(op[1] === ":" && /\w$/.test(out) && src[i + 1] === ":")) {
      pendingSpace = true;
      emit(op[1]);
      pendingSpace = true;
      seenCode = true;
      i += op[1].length;
      continue;
    }
    if (ch === "-" || ch === "!") {
      // Binary minus gets spaces; unary minus / not stays attached.
      const unary = !out.trim() || /[=(,[{?:!<>+\-*/%&|]\s*$/.test(out);
      if (!unary && ch === "-") {
        pendingSpace = true;
        emit("-");
        pendingSpace = true;
      } else emit(ch);
      seenCode = true;
      i++;
      continue;
    }
    let j = i;
    while (j < n && /[^\s"{}[\](),=!<>?:+*/%&|#]/.test(src[j]) && !(src[j] === "-" && j > i && /\s/.test(src[j - 1] ?? ""))) {
      if (src[j] === "/" && (src[j + 1] === "/" || src[j + 1] === "*")) break;
      j++;
    }
    if (j === i) j = i + 1;
    emit(src.slice(i, j));
    seenCode = true;
    i = j;
  }
  out = out.trim();
  return { text: out, comment, net, leadingClose, heredoc, blockComment };
}

export function formatHcl(src: string, o: HclOptions): string {
  const lines = src.replace(/\r\n?/g, "\n").replace(/\t/g, "  ").split("\n");
  const res: Line[] = [];
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) {
      if (!(o.collapseBlank && res[res.length - 1]?.kind === "blank")) res.push({ kind: "blank" });
      continue;
    }
    const s = scanLine(raw.trim());
    const d = Math.max(0, depth - s.leadingClose);
    const pad = " ".repeat(d * o.indent);
    const body = s.text + (s.comment ? (s.text ? " " : "") + s.comment : "");
    const attr = /^("[^"]*"|[A-Za-z_][\w-]*)\s=\s/.test(s.text) && !/^\S+\s==/.test(s.text);
    res.push({ kind: "code", text: pad + body, depth: d, attr, opens: s.net > 0 });
    depth = Math.max(0, depth + s.net);
    if (s.blockComment) {
      while (++i < lines.length) {
        res.push({ kind: "raw", text: lines[i] });
        if (lines[i].includes("*/")) break;
      }
    } else if (s.heredoc) {
      const { id, strip } = s.heredoc;
      while (++i < lines.length) {
        const l = lines[i];
        if ((strip ? l.trim() : l.trimEnd()) === id || l.trim() === id) {
          res.push({ kind: "raw", text: " ".repeat(d * o.indent) + id });
          break;
        }
        res.push({ kind: "raw", text: l });
      }
    }
  }
  if (depth > 0) throw new Error(`Unclosed bracket: ${depth} "{", "[" or "(" never closed`);
  if (o.align) {
    // Align "=" in runs of attribute lines at the same depth. A line that opens a multi-line value ends its run.
    let run: number[] = [];
    const flush = () => {
      if (run.length > 1) {
        const keyLen = (k: number) => (res[k] as { text: string }).text.indexOf(" = ");
        const w = Math.max(...run.map(keyLen));
        for (const k of run) {
          const ln = res[k] as { text: string };
          const at = keyLen(k);
          ln.text = ln.text.slice(0, at) + " ".repeat(w - at) + ln.text.slice(at);
        }
      }
      run = [];
    };
    let runDepth = -1;
    for (let k = 0; k < res.length; k++) {
      const ln = res[k];
      if (ln.kind !== "code") {
        flush();
        continue;
      }
      if (!ln.attr || (run.length && ln.depth !== runDepth)) flush();
      if (ln.attr) {
        run.push(k);
        runDepth = ln.depth;
        // A line that opens a multi-line value joins the run above it, then ends it.
        if (ln.opens) flush();
      }
    }
    flush();
  }
  const out = res.map((l) => (l.kind === "blank" ? "" : l.text.replace(/\s+$/, "")));
  while (out.length && out[0] === "") out.shift();
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n") + "\n";
}
