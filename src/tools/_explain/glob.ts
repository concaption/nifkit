// Glob and .gitignore pattern matching, compiled to regular expressions.

/** Expand {a,b} alternatives and {1..3} ranges (nested braces supported). */
export function expandBraces(p: string): string[] {
  let depth = 0,
    start = -1;
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === "\\") {
      i++;
      continue;
    }
    if (ch === "{") {
      if (depth++ === 0) start = i;
    } else if (ch === "}" && depth > 0 && --depth === 0) {
      const inner = p.slice(start + 1, i);
      const pre = p.slice(0, start),
        post = p.slice(i + 1);
      const range = /^(-?\d+)\.\.(-?\d+)$/.exec(inner) ?? /^([a-zA-Z])\.\.([a-zA-Z])$/.exec(inner);
      let alts: string[] | null = null;
      if (range) {
        const num = /\d/.test(range[1]);
        const a = num ? Number(range[1]) : range[1].charCodeAt(0),
          b = num ? Number(range[2]) : range[2].charCodeAt(0);
        alts = [];
        const step = a <= b ? 1 : -1;
        for (let k = a; step > 0 ? k <= b : k >= b; k += step) {
          alts.push(num ? String(k) : String.fromCharCode(k));
          if (alts.length > 1000) break;
        }
      } else {
        const parts: string[] = [];
        let d = 0,
          cur = "";
        for (let j = 0; j < inner.length; j++) {
          const c = inner[j];
          if (c === "\\") {
            cur += c + (inner[j + 1] ?? "");
            j++;
            continue;
          }
          if (c === "{") d++;
          if (c === "}") d--;
          if (c === "," && d === 0) {
            parts.push(cur);
            cur = "";
          } else cur += c;
        }
        parts.push(cur);
        if (parts.length > 1) alts = parts;
      }
      if (!alts) return expandBraces(pre + "\\{" + inner + "\\}" + post).map((x) => x);
      return alts.flatMap((alt) => expandBraces(pre + alt + post));
    }
  }
  return [p];
}

const reEsc = (c: string) => (/[.*+?^${}()|[\]\\/]/.test(c) ? "\\" + c : c);

/** Body regex for one glob (no anchors). */
export function globBody(p: string, dot: boolean): string {
  let re = "";
  const segStart = (i: number) => i === 0 || p[i - 1] === "/";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "\\") {
      re += reEsc(p[i + 1] ?? "\\");
      i++;
    } else if (c === "*") {
      if (p[i + 1] === "*" && segStart(i) && (p[i + 2] === "/" || i + 2 === p.length)) {
        // globstar segment
        const nodot = dot ? "" : "(?!\\.)";
        if (p[i + 2] === "/") {
          re += `(?:${nodot}[^/]*/)*`;
          i += 2;
        } else {
          re += `(?:${nodot}[^/]*(?:/|$))*`;
          i += 1;
        }
      } else {
        while (p[i + 1] === "*") i++;
        re += (segStart(i) && !dot ? "(?!\\.)" : "") + "[^/]*";
      }
    } else if (c === "?") re += (segStart(i) && !dot ? "(?!\\.)" : "") + "[^/]";
    else if (c === "[") {
      const end = p.indexOf("]", i + 2);
      if (end < 0) {
        re += "\\[";
        continue;
      }
      let body = p.slice(i + 1, end);
      let neg = false;
      if (body[0] === "!" || body[0] === "^") {
        neg = true;
        body = body.slice(1);
      }
      body = body
        .replace(/\[:(\w+):\]/g, (_, n: string) => ({ alpha: "a-zA-Z", digit: "0-9", alnum: "a-zA-Z0-9", upper: "A-Z", lower: "a-z", space: "\\s", xdigit: "0-9a-fA-F", punct: "!-\\/:-@\\[-`{-~" })[n] ?? "")
        .replace(/\\(?![\]\-^\\sdw])/g, "\\\\")
        .replace(/[\]^]/g, (m) => "\\" + m);
      re += neg ? `[^/${body}]` : `[${body}]`;
      i = end;
    } else re += reEsc(c);
  }
  return re;
}

export type Rule = { raw: string; line: number; neg: boolean; dirOnly: boolean; re: RegExp; invalid?: boolean };

export function compileGlob(pattern: string, line: number, o: { dot: boolean; nocase: boolean; base: boolean }): Rule | null {
  let p = pattern.trim();
  if (!p || p.startsWith("#")) return null;
  let neg = false;
  if (p.startsWith("!")) {
    neg = true;
    p = p.slice(1);
  }
  if (p.startsWith("./")) p = p.slice(2);
  const alts = expandBraces(p).map((x) => {
    const b = globBody(x, o.dot);
    return o.base && !x.includes("/") ? `(?:^|/)${b}$` : `^${b}$`;
  });
  try {
    return { raw: pattern.trim(), line, neg, dirOnly: false, re: new RegExp(alts.join("|"), o.nocase ? "i" : "") };
  } catch {
    return { raw: pattern.trim(), line, neg, dirOnly: false, re: /$^/, invalid: true };
  }
}

export function compileGitignore(pattern: string, line: number, nocase: boolean): Rule | null {
  let p = pattern.replace(/(?<!\\)\s+$/, "");
  if (!p || p.startsWith("#")) return null;
  let neg = false;
  if (p.startsWith("!")) {
    neg = true;
    p = p.slice(1);
  } else if (p.startsWith("\\!") || p.startsWith("\\#")) p = p.slice(1);
  let dirOnly = false;
  if (p.endsWith("/")) {
    dirOnly = true;
    p = p.slice(0, -1);
  }
  const anchored = p.includes("/");
  if (p.startsWith("/")) p = p.slice(1);
  let body = globBody(p, true);
  if (!anchored) body = `(?:.*/)?${body}`;
  try {
    return { raw: pattern.trim(), line, neg, dirOnly, re: new RegExp(`^${body}$`, nocase ? "i" : "") };
  } catch {
    return { raw: pattern.trim(), line, neg, dirOnly, re: /$^/, invalid: true };
  }
}

export type Verdict = { match: boolean; by?: Rule; viaDir?: string };

/** Glob mode: matched if any positive pattern matches and no negated one does. */
export function testGlob(path: string, rules: Rule[]): Verdict {
  let by: Rule | undefined;
  for (const r of rules) if (!r.neg && r.re.test(path)) {
    by = r;
    break;
  }
  if (!by) return { match: false };
  for (const r of rules) if (r.neg && r.re.test(path)) return { match: false, by: r };
  return { match: true, by };
}

/** .gitignore mode: last matching rule wins; a file inside an ignored directory stays ignored. */
export function testGitignore(path: string, isDir: boolean, rules: Rule[]): Verdict {
  const parts = path.split("/");
  for (let k = 1; k < parts.length; k++) {
    const dir = parts.slice(0, k).join("/");
    const v = decide(dir, true, rules);
    if (v.match) return { match: true, by: v.by, viaDir: dir + "/" };
  }
  return decide(path, isDir, rules);
}
function decide(path: string, isDir: boolean, rules: Rule[]): Verdict {
  let res: Verdict = { match: false };
  for (const r of rules) {
    if (r.dirOnly && !isDir) continue;
    if (r.re.test(path)) res = { match: !r.neg, by: r };
  }
  return res;
}
