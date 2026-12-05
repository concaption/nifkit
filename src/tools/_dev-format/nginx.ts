// nginx.conf formatter: tokenizes directives, blocks, comments and quoted strings, then prints with consistent
// indentation, optional value alignment, and at most one blank line between statements. *_by_lua_block bodies are
// kept as written (re-indented only), since they are Lua, not nginx syntax.

export type NginxOptions = {
  indent: string;
  /** Pad directive names so values in a run of simple directives line up. */
  align: boolean;
  /** Keep single blank lines that separate statements. */
  keepBlank: boolean;
  /** Blank line after every closing brace of a block. */
  blankAfterBlock: boolean;
};

type Tok = { type: "word" | "str" | "open" | "close" | "semi" | "comment"; text: string; nl: number; line: number; sp: boolean };
type Node =
  | { kind: "dir"; words: Tok[]; comment?: string; blank: boolean }
  | { kind: "block"; words: Tok[]; children: Node[]; comment?: string; blank: boolean }
  | { kind: "raw"; words: Tok[]; body: string; blank: boolean }
  | { kind: "comment"; text: string; blank: boolean; trailing: boolean };

function tokenize(src: string): { toks: Tok[]; raws: Map<number, string> } {
  const toks: Tok[] = [];
  const raws = new Map<number, string>();
  let i = 0;
  let nl = 0;
  let line = 1;
  let sp = true;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === "\n") {
      nl++;
      line++;
      sp = true;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      sp = true;
      i++;
      continue;
    }
    if (ch === "#") {
      let j = src.indexOf("\n", i);
      if (j < 0) j = n;
      toks.push({ type: "comment", text: src.slice(i, j).trimEnd(), nl, line, sp });
      nl = 0;
      sp = false;
      i = j;
      continue;
    }
    if (ch === "{" || ch === "}" || ch === ";") {
      toks.push({ type: ch === "{" ? "open" : ch === "}" ? "close" : "semi", text: ch, nl, line, sp });
      nl = 0;
      sp = false;
      i++;
      // A Lua block: copy its body verbatim up to the matching brace.
      if (ch === "{") {
        const words: Tok[] = [];
        for (let k = toks.length - 2; k >= 0 && (toks[k].type === "word" || toks[k].type === "str"); k--) words.unshift(toks[k]);
        if (words.length && /_by_lua_block$|^lua_block$|_lua_block$/.test(words[0].text)) {
          let depth = 1;
          let j = i;
          let q = "";
          for (; j < n; j++) {
            const c2 = src[j];
            if (q) {
              if (c2 === "\\") j++;
              else if (c2 === q) q = "";
              continue;
            }
            if (c2 === '"' || c2 === "'") q = c2;
            else if (c2 === "-" && src[j + 1] === "-") {
              const e = src.indexOf("\n", j);
              j = e < 0 ? n : e;
              line++;
            } else if (c2 === "\n") line++;
            else if (c2 === "{") depth++;
            else if (c2 === "}" && --depth === 0) break;
          }
          if (depth !== 0) throw new Error(`Unclosed Lua block "${words[0].text}" (line ${words[0].line})`);
          raws.set(toks.length - 1, src.slice(i, j));
          i = j;
        }
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n && src[j] !== ch) {
        if (src[j] === "\\") j++;
        if (src[j] === "\n") line++;
        j++;
      }
      if (j >= n) throw new Error(`Unclosed quote (line ${line})`);
      toks.push({ type: "str", text: src.slice(i, j + 1), nl, line, sp });
      nl = 0;
      sp = false;
      i = j + 1;
      continue;
    }
    let j = i;
    while (j < n && !/[\s;{}"'#]/.test(src[j])) {
      // ${var} inside a word
      if (src[j] === "$" && src[j + 1] === "{") {
        const e = src.indexOf("}", j);
        j = e < 0 ? n : e + 1;
        continue;
      }
      j++;
    }
    // "#" inside a word (e.g. a URL fragment) is not a comment.
    while (j < n && src[j] === "#" && j > i) {
      j++;
      while (j < n && !/[\s;{}"']/.test(src[j])) j++;
    }
    toks.push({ type: "word", text: src.slice(i, j), nl, line, sp });
    nl = 0;
    sp = false;
    i = j;
  }
  return { toks, raws };
}

function parse(toks: Tok[], raws: Map<number, string>): Node[] {
  let p = 0;
  function list(depth: number): Node[] {
    const out: Node[] = [];
    let words: Tok[] = [];
    while (p < toks.length) {
      const tk = toks[p];
      const blank = tk.nl > 1;
      if (tk.type === "comment") {
        const trailing = tk.nl === 0 && out.length > 0 && words.length === 0;
        if (trailing) {
          const last = out[out.length - 1];
          if (last.kind === "dir" && !last.comment) last.comment = tk.text;
          else out.push({ kind: "comment", text: tk.text, blank, trailing: true });
        } else out.push({ kind: "comment", text: tk.text, blank: words.length ? false : blank, trailing: false });
        p++;
        continue;
      }
      if (tk.type === "word" || tk.type === "str") {
        words.push(tk);
        p++;
        continue;
      }
      if (tk.type === "semi") {
        if (!words.length) {
          p++;
          continue;
        }
        out.push({ kind: "dir", words, blank: words[0].nl > 1 });
        words = [];
        p++;
        continue;
      }
      if (tk.type === "open") {
        if (!words.length) throw new Error(`"{" without a directive name (line ${tk.line})`);
        const raw = raws.get(p);
        p++;
        if (raw !== undefined) {
          // Skip the closing brace token that follows the raw body.
          if (toks[p]?.type === "close") p++;
          out.push({ kind: "raw", words, body: raw, blank: words[0].nl > 1 });
        } else {
          const children = list(depth + 1);
          const close = toks[p];
          if (!close || close.type !== "close") throw new Error(`Missing "}" for "${words[0].text}" opened on line ${words[0].line}`);
          p++;
          const blockNode: Node = { kind: "block", words, children, blank: words[0].nl > 1 };
          const after = toks[p];
          if (after && after.type === "comment" && after.nl === 0) {
            blockNode.comment = after.text;
            p++;
          }
          out.push(blockNode);
        }
        words = [];
        continue;
      }
      if (tk.type === "close") {
        if (depth === 0) throw new Error(`Unexpected "}" (line ${tk.line})`);
        if (words.length) throw new Error(`Missing ";" after "${words.map((w) => w.text).join(" ")}" (line ${words[0].line})`);
        return out;
      }
    }
    if (words.length) throw new Error(`Missing ";" after "${words.map((w) => w.text).join(" ")}" (line ${words[0].line})`);
    if (depth > 0) throw new Error(`Missing "}" at end of file`);
    return out;
  }
  return list(0);
}

/** Words of a statement; a word that started on a new line in the source starts a continuation line. */
function renderWords(words: Tok[], pad: string, nameWidth: number) {
  const name = words[0].text;
  let s = name;
  const rest = words.slice(1);
  if (rest.length) s += " ".repeat(Math.max(1, nameWidth - name.length + 1));
  const contPad = pad + " ".repeat(Math.max(name.length + 1, nameWidth + 1));
  rest.forEach((w, k) => {
    if (k > 0) s += w.nl > 0 ? "\n" + contPad : w.sp ? " " : "";
    s += w.text;
  });
  return s;
}

function dedentBody(body: string, pad: string) {
  const lines = body.replace(/^\s*\n/, "").replace(/\s+$/, "").split("\n");
  const ind = Math.min(...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length));
  return lines.map((l) => (l.trim() ? pad + l.slice(Number.isFinite(ind) ? ind : 0) : "")).join("\n");
}

export function formatNginx(src: string, o: NginxOptions): string {
  const { toks, raws } = tokenize(src.replace(/\r\n?/g, "\n"));
  const tree = parse(toks, raws);
  const out: string[] = [];
  function emit(nodes: Node[], level: number) {
    const pad = o.indent.repeat(level);
    // Alignment widths per run of simple single-line directives.
    const widths = new Array(nodes.length).fill(0);
    if (o.align) {
      let runStart = 0;
      const flush = (end: number) => {
        let w = 0;
        for (let k = runStart; k < end; k++) {
          const nd = nodes[k];
          if (nd.kind === "dir" && nd.words.length > 1) w = Math.max(w, nd.words[0].text.length);
        }
        for (let k = runStart; k < end; k++) widths[k] = w;
      };
      nodes.forEach((nd, k) => {
        const breaks = nd.kind !== "dir" || (nd.blank && o.keepBlank) || (nd.kind === "dir" && nd.words.length === 1);
        if (breaks) {
          flush(k);
          runStart = nd.kind === "dir" ? k : k + 1;
        }
      });
      flush(nodes.length);
    }
    nodes.forEach((nd, k) => {
      if (k > 0 && nd.blank && o.keepBlank && out[out.length - 1] !== "") out.push("");
      if (nd.kind === "comment") {
        if (nd.trailing && out.length) out[out.length - 1] += " " + nd.text;
        else out.push(pad + nd.text);
        return;
      }
      if (nd.kind === "dir") {
        out.push(pad + renderWords(nd.words, pad, nd.words.length > 1 ? widths[k] : 0) + ";" + (nd.comment ? " " + nd.comment : ""));
        return;
      }
      if (nd.kind === "raw") {
        out.push(pad + renderWords(nd.words, pad, 0) + " {");
        const body = dedentBody(nd.body, pad + o.indent);
        if (body.trim()) out.push(body);
        out.push(pad + "}");
        return;
      }
      out.push(pad + renderWords(nd.words, pad, 0) + " {");
      emit(nd.children, level + 1);
      out.push(pad + "}" + (nd.comment ? " " + nd.comment : ""));
      if (o.blankAfterBlock && k < nodes.length - 1) out.push("");
    });
  }
  emit(tree, 0);
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
