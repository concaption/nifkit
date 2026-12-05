// CSS checks: structure (braces, strings, comments) by hand, then css-tree for parse errors, unknown
// properties/at-rules and value validation against the CSS specs' grammars. Messages are `t` keys (c_ prefix).
import type { CssNode } from "css-tree";
import type { Issue } from "./ui";
import { suggest } from "./yaml";

function structure(src: string, issues: Issue[], pos: (o: number) => { line: number; col: number }) {
  const stack: number[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      if (end < 0) {
        issues.push({ severity: "error", code: "c_unclosedComment", ...pos(i) });
        return;
      }
      i = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== ch && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      if (src[j] !== ch) issues.push({ severity: "error", code: "c_unclosedString", ...pos(i) });
      i = j + 1;
      continue;
    }
    if (ch === "{") stack.push(i);
    else if (ch === "}") {
      if (!stack.length) issues.push({ severity: "error", code: "c_strayBrace", ...pos(i) });
      else stack.pop();
    }
    i++;
  }
  for (const o of stack) issues.push({ severity: "error", code: "c_unclosedBlock", ...pos(o) });
}

export type CssStats = { rules: number; decls: number; important: number; prefixed: number };

export async function checkCss(src: string, opts: { prefixes: boolean; practice: boolean }) {
  const csstree = await import("css-tree");
  const lexer = csstree.lexer as unknown as {
    properties: Record<string, unknown>;
    checkAtruleName: (n: string) => Error | undefined;
    matchProperty: (p: string, v: unknown) => { error: (Error & { rawMessage?: string; syntax?: string; loc?: { start: { line: number; column: number } } }) | null };
  };
  const issues: Issue[] = [];
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) starts.push(i + 1);
  const pos = (off: number) => {
    let lo = 0,
      hi = starts.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (starts[m] <= off) lo = m;
      else hi = m - 1;
    }
    return { line: lo + 1, col: off - starts[lo] + 1 };
  };
  structure(src, issues, pos);
  const ast = csstree.parse(src, {
    positions: true,
    onParseError(e: { message: string; line?: number; column?: number }) {
      issues.push({ severity: "error", code: "c_parse", vars: { m: e.message }, line: e.line, col: e.column });
    },
  });
  const props = Object.keys(lexer.properties);
  const st: CssStats = { rules: 0, decls: 0, important: 0, prefixed: 0 };
  csstree.walk(ast, {
    enter(node: CssNode) {
      const at = node.loc ? { line: node.loc.start.line, col: node.loc.start.column } : {};
      if (node.type === "Atrule") {
        const name = node.name.toLowerCase();
        if (!/^-/.test(name) && lexer.checkAtruleName(name)) issues.push({ severity: "error", code: "c_unknownAtrule", vars: { name }, ...at });
        if (name === "import" && st.rules > 0) issues.push({ severity: "error", code: "c_lateImport", ...at });
        if (name === "charset" && node.loc && node.loc.start.offset !== 0) issues.push({ severity: "error", code: "c_lateCharset", ...at });
      }
      if (node.type === "Rule") {
        st.rules++;
        const block = node.block.children;
        if (opts.practice && block.isEmpty) issues.push({ severity: "warning", code: "c_emptyRule", ...at });
        const seen = new Map<string, string>();
        block.forEach((d: CssNode) => {
          if (d.type !== "Declaration") return;
          const p = d.property.toLowerCase();
          const v = csstree.generate(d.value);
          if (opts.practice && seen.has(p) && !p.startsWith("--") && seen.get(p) === v) {
            issues.push({ severity: "warning", code: "c_dupDecl", vars: { prop: p }, ...(d.loc ? { line: d.loc.start.line, col: d.loc.start.column } : {}) });
          }
          seen.set(p, v);
        });
      }
      if (node.type === "Declaration") {
        st.decls++;
        const p = node.property;
        const lp = p.toLowerCase();
        if (node.important) st.important++;
        if (lp.startsWith("--")) return;
        const vendor = /^-(webkit|moz|ms|o)-/.test(lp);
        if (vendor) {
          st.prefixed++;
          if (opts.prefixes) {
            const plain = lp.replace(/^-(webkit|moz|ms|o)-/, "");
            if (lexer.properties[plain]) issues.push({ severity: "info", code: "c_prefixed", vars: { prop: lp, plain }, ...at });
          }
        }
        if (p !== lp) issues.push({ severity: "info", code: "c_caseProp", vars: { prop: p }, ...at });
        const raw = node.value.type === "Raw" ? node.value.value : csstree.generate(node.value);
        if (/\b(var|env|attr)\(/i.test(raw) || /^\s*$/.test(raw)) {
          if (/^\s*$/.test(raw)) issues.push({ severity: "error", code: "c_emptyValue", vars: { prop: p }, ...at });
          return;
        }
        const r = lexer.matchProperty(lp, node.value);
        if (r.error) {
          if (r.error.name === "SyntaxReferenceError") {
            if (!vendor) {
              const s = suggest(lp, props);
              issues.push({ severity: "error", code: s ? "c_unknownPropHint" : "c_unknownProp", vars: { prop: p, hint: s }, ...at });
            }
          } else {
            const loc = r.error.loc?.start;
            issues.push({
              severity: vendor ? "warning" : "error",
              code: "c_badValue",
              vars: { prop: lp, value: raw.trim().slice(0, 80) },
              path: r.error.syntax ? `${lp}: ${r.error.syntax}` : undefined,
              ...(loc ? { line: loc.line, col: loc.column } : at),
            });
          }
        }
        if (opts.practice && node.important && st.important === 6) issues.push({ severity: "info", code: "c_manyImportant", ...at });
      }
      if (node.type === "PseudoClassSelector" || node.type === "PseudoElementSelector") {
        const n = node.name.toLowerCase();
        const list = node.type === "PseudoClassSelector" ? PSEUDO_CLASSES : PSEUDO_ELEMENTS;
        if (!n.startsWith("-") && !list.has(n)) issues.push({ severity: "warning", code: node.type === "PseudoClassSelector" ? "c_unknownPseudo" : "c_unknownPseudoEl", vars: { name: n }, ...at });
      }
    },
  });
  // Dedupe (structure and parser can report the same spot)
  const seenKey = new Set<string>();
  const out = issues.filter((i) => {
    const k = `${i.line}:${i.col}:${i.code}`;
    if (seenKey.has(k)) return false;
    seenKey.add(k);
    return true;
  });
  out.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || (a.col ?? 0) - (b.col ?? 0));
  return { issues: out, stats: st };
}

const PSEUDO_CLASSES = new Set(
  "active any-link autofill blank checked current default defined dir disabled empty enabled first first-child first-of-type focus focus-visible focus-within fullscreen future has host host-context hover in-range indeterminate invalid is lang last-child last-of-type left link local-link modal not nth-child nth-col nth-last-child nth-last-col nth-last-of-type nth-of-type only-child only-of-type optional out-of-range past paused picture-in-picture placeholder-shown playing popover-open read-only read-write required right root scope state target target-within user-invalid user-valid valid visited where open closed muted volume-locked seeking stalled buffering".split(
    " ",
  ),
);
const PSEUDO_ELEMENTS = new Set("after backdrop before cue cue-region file-selector-button first-letter first-line grammar-error highlight marker part placeholder selection slotted spelling-error target-text view-transition view-transition-group view-transition-image-pair view-transition-new view-transition-old details-content picker-icon checkmark scroll-marker scroll-marker-group column".split(" "));
