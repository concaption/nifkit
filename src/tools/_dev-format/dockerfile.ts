// Dockerfile formatter: instruction casing, spacing, continuation indentation, exec-form JSON, && chains.
// Works line by line (no shell parsing beyond quotes), keeps heredoc bodies and comments as written.

export type DockerOptions = {
  uppercase: boolean;
  /** Spaces before a continued line. */
  indent: number;
  /** Put each "&&" / "||" of a RUN command on its own continued line. */
  splitChains: boolean;
  /** Rewrite exec-form arrays as ["a", "b"]. */
  normalizeJson: boolean;
  /** Rewrite legacy "ENV KEY value" as "ENV KEY=value". */
  envEquals: boolean;
  /** Blank line before every FROM after the first. */
  blankBeforeFrom: boolean;
  /** Collapse several blank lines into one. */
  collapseBlank: boolean;
};

const INSTRUCTIONS = new Set(["FROM", "RUN", "CMD", "LABEL", "MAINTAINER", "EXPOSE", "ENV", "ADD", "COPY", "ENTRYPOINT", "VOLUME", "USER", "WORKDIR", "ARG", "ONBUILD", "STOPSIGNAL", "HEALTHCHECK", "SHELL"]);
const JSON_FORMS = new Set(["CMD", "ENTRYPOINT", "RUN", "SHELL", "VOLUME", "ADD", "COPY"]);

/** Split on top-level "&&" / "||" outside quotes and $( ) / ` `. */
function splitChain(s: string): string[] {
  const parts: string[] = [];
  let q = "";
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === "\\" && q === '"') i++;
      else if (ch === q) q = "";
      continue;
    }
    if (ch === "\\") {
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") q = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (depth === 0 && (s.startsWith("&&", i) || s.startsWith("||", i))) {
      parts.push(s.slice(start, i).trim());
      start = i;
      i++;
    }
  }
  parts.push(s.slice(start).trim());
  return parts.filter(Boolean);
}

function tryJson(args: string): string | null {
  const a = args.trim();
  if (!a.startsWith("[") || !a.endsWith("]")) return null;
  try {
    const v = JSON.parse(a);
    if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return null;
    return "[" + v.map((x) => JSON.stringify(x)).join(", ") + "]";
  } catch {
    return null;
  }
}

/** Legacy "ENV KEY some value" -> KEY="some value". Leaves the modern KEY=value form alone. */
function envFix(args: string) {
  const m = /^([A-Za-z_][\w.-]*)\s+(.+)$/s.exec(args.trim());
  if (!m || /^[A-Za-z_][\w.-]*=/.test(args.trim())) return args;
  const v = m[2].trim();
  const quoted = /^".*"$|^'.*'$/s.test(v) || !/[\s"'\\$]/.test(v) ? v : `"${v.replace(/(["\\])/g, "\\$1")}"`;
  return `${m[1]}=${quoted}`;
}

export function formatDockerfile(src: string, o: DockerOptions): string {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  const pad = " ".repeat(o.indent);
  let escape = "\\";
  let i = 0;
  let sawInstruction = false;
  let sawFrom = false;
  // Parser directives: leading "# key=value" comments.
  while (i < lines.length) {
    const m = /^\s*#\s*(syntax|escape|check)\s*=\s*(.*?)\s*$/i.exec(lines[i]);
    if (!m) break;
    if (m[1].toLowerCase() === "escape" && (m[2] === "`" || m[2] === "\\")) escape = m[2];
    out.push(`# ${m[1].toLowerCase()}=${m[2]}`);
    i++;
  }
  const continues = (l: string) => {
    const tr = l.replace(/\s+$/, "");
    return tr.endsWith(escape) && !tr.endsWith(escape + escape);
  };
  const push = (l: string) => {
    if (l === "" && (out.length === 0 || (o.collapseBlank && out[out.length - 1] === ""))) return;
    out.push(l);
  };
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      push("");
      i++;
      continue;
    }
    if (trimmed.startsWith("#")) {
      push(trimmed);
      i++;
      continue;
    }
    // Collect the physical lines of one instruction.
    const segs: string[] = [];
    const comments: Map<number, string[]> = new Map();
    let cur = line;
    while (true) {
      const cont = continues(cur);
      const body = cont ? cur.replace(/\s+$/, "").slice(0, -1) : cur;
      segs.push(body.trim());
      i++;
      if (!cont) break;
      // Comment and empty lines inside a continuation belong to the instruction.
      while (i < lines.length && (/^\s*#/.test(lines[i]) || !lines[i].trim())) {
        if (lines[i].trim()) {
          const list = comments.get(segs.length) ?? [];
          list.push(lines[i].trim());
          comments.set(segs.length, list);
        }
        i++;
      }
      if (i >= lines.length) break;
      cur = lines[i];
    }
    const first = segs[0];
    const km = /^(\S+)(\s+([\s\S]*))?$/.exec(first);
    let kw = km ? km[1] : first;
    const upper = kw.toUpperCase();
    const known = INSTRUCTIONS.has(upper);
    if (known && o.uppercase) kw = upper;
    if (upper === "FROM") {
      if (sawFrom && o.blankBeforeFrom && out.length && out[out.length - 1] !== "") {
        // Put the blank line above any comment block that introduces this stage.
        let k = out.length;
        while (k > 0 && out[k - 1].startsWith("#") && !/^# (syntax|escape|check)=/.test(out[k - 1])) k--;
        if (k > 0 && out[k - 1] !== "") out.splice(k, 0, "");
      }
      sawFrom = true;
    }
    sawInstruction = true;
    segs[0] = km?.[3]?.trim() ?? "";
    // ONBUILD wraps another instruction: format its keyword too.
    if (upper === "ONBUILD" && segs[0]) {
      const inner = /^(\S+)([\s\S]*)$/.exec(segs[0]);
      if (inner && INSTRUCTIONS.has(inner[1].toUpperCase()) && o.uppercase) segs[0] = inner[1].toUpperCase() + inner[2];
    }
    // Normalize inner whitespace of FROM / simple instructions (not RUN, whose spacing may matter).
    if (["FROM", "EXPOSE", "USER", "WORKDIR", "STOPSIGNAL", "ARG", "MAINTAINER"].includes(upper)) {
      for (let s = 0; s < segs.length; s++) segs[s] = segs[s].replace(/\s+/g, " ");
      if (upper === "FROM") segs[0] = segs[0].replace(/\s+as\s+/i, o.uppercase ? " AS " : " as ");
    }
    const joined = segs.filter((s) => s !== "").join(" ");
    // Heredoc: keep the body verbatim.
    const hd = /<<(-?)(["']?)([A-Za-z_][\w]*)\2/.exec(first);
    if (hd && segs.length === 1) {
      out.push(`${kw} ${segs[0]}`.trimEnd());
      const delim = hd[3];
      while (i < lines.length) {
        const l = lines[i++];
        out.push(l);
        if ((hd[1] ? l.trim() : l) === delim) break;
      }
      continue;
    }
    if (o.normalizeJson && JSON_FORMS.has(upper)) {
      const j = tryJson(joined.replace(/^--\S+\s+/g, ""));
      const flags = /^((?:--\S+\s+)*)/.exec(joined)?.[1] ?? "";
      if (j) {
        out.push(`${kw} ${flags}${j}`);
        continue;
      }
    }
    if (o.envEquals && upper === "ENV" && segs.length === 1) segs[0] = envFix(segs[0]);
    // Each piece is one output line; comments found inside the continuation stay above the line they preceded.
    let pieces = segs.map((text, k) => ({ text, notes: comments.get(k) ?? [] })).filter((p, k) => p.text !== "" || k === 0 || p.notes.length);
    if (o.splitChains && upper === "RUN" && !joined.trimStart().startsWith("[")) {
      // Re-split the whole command on && / ||, then hang each inner comment above the piece where its line started.
      let all = "";
      const starts: number[] = [];
      segs.forEach((sg, k) => {
        if (all && sg) all += " ";
        starts[k] = all.length;
        all += sg;
      });
      const parts = splitChain(all);
      let from = 0;
      const offs = parts.map((pt) => (from = all.indexOf(pt, from)));
      const split = parts.map((text) => ({ text: text.replace(/^(&&|\|\|)\s*/, "$1 "), notes: [] as string[] }));
      comments.forEach((list, k) => {
        const at = starts[k] ?? all.length;
        let idx = 0;
        offs.forEach((o2, n) => o2 <= at && (idx = n));
        split[idx]?.notes.push(...list);
      });
      if (split.length) pieces = split;
    }
    if (pieces.length <= 1 && !pieces[0]?.notes.length) {
      out.push(`${kw} ${pieces[0]?.text ?? ""}`.trimEnd());
      continue;
    }
    pieces.forEach((p, k) => {
      for (const cm of p.notes) out.push(pad + cm);
      const text = k === 0 ? `${kw} ${p.text}`.trimEnd() : pad + p.text;
      out.push(k < pieces.length - 1 ? `${text} ${escape}` : text);
    });
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  if (!sawInstruction && !out.length) return "";
  return out.join("\n") + "\n";
}
