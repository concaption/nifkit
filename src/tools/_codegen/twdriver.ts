// Drivers for the two Tailwind tools: whole inputs (class lists, HTML snippets, CSS files) in, code out.
import { parseCss, splitSelectors, type CssNode } from "./css";
import { declToTw, mediaToVariant, pseudoToVariant, splitClass, twToCss, variantOf, type Decl } from "./tailwind";

// ---- Tailwind -> CSS ------------------------------------------------------------------------------------
export type TwToCssOptions = { mode: "combined" | "perClass"; selector: string; colors: "oklch" | "hex"; rem: number };

/** Classes from a class list, or from class="..." / className="..." attributes in pasted markup. */
export function extractClasses(input: string): string[] {
  const attrs = [...input.matchAll(/\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/g)];
  const text = attrs.length ? attrs.map((m) => m[1] ?? m[2] ?? m[3]).join(" ") : input;
  const out: string[] = [];
  for (const c of text.split(/\s+/)) if (c && !out.includes(c)) out.push(c);
  return out;
}

const escapeClass = (c: string) => c.replace(/([^A-Za-z0-9_-])/g, "\\$1").replace(/^(\d)/, "\\3$1 ");

export function tailwindToCss(input: string, o: TwToCssOptions): { code: string; unknown: string[] } {
  const classes = extractClasses(input);
  const unknown: string[] = [];
  // key: media queries joined + selector -> declarations
  const groups = new Map<string, { media: string[]; selector: string; decls: Decl[] }>();
  for (const cls of classes) {
    const { variants, base, important } = splitClass(cls);
    const decls = twToCss(base, { colors: o.colors, rem: o.rem });
    const vs = variants.map(variantOf);
    if (!decls || vs.some((v) => !v)) {
      unknown.push(cls);
      continue;
    }
    let selector = o.mode === "combined" ? o.selector.trim() || ".element" : "." + escapeClass(cls);
    const media: string[] = [];
    const parents: string[] = [];
    for (const v of vs) {
      if (!v) continue;
      if (v.kind === "pseudo") selector += v.sel.startsWith(" ") || v.sel.startsWith(">") ? v.sel : v.sel;
      else if (v.kind === "media") media.push(v.query);
      else parents.push(v.sel);
    }
    if (/^(space-[xy]|divide-[xy])/.test(base)) selector += " > :not(:last-child)";
    if (parents.length) selector = parents.join(" ") + " " + selector;
    const key = media.join("|") + "@@" + selector;
    const g = groups.get(key) ?? { media, selector, decls: [] };
    for (const [p, v] of decls) {
      const val = important ? `${v} !important` : v;
      const at = g.decls.findIndex(([x]) => x === p);
      if (at >= 0) g.decls[at] = [p, val];
      else g.decls.push([p, val]);
    }
    groups.set(key, g);
  }
  // Base rules first, then each media query in breakpoint order (as Tailwind does).
  const sorted = [...groups.values()].sort((a, b) => a.media.length - b.media.length);
  const blocks = sorted.map((g) => {
    let pad = "";
    const open: string[] = [];
    for (const q of g.media) {
      open.push(`${pad}@media ${q} {`);
      pad += "  ";
    }
    const body = [`${pad}${g.selector} {`, ...g.decls.map(([p, v]) => `${pad}  ${p}: ${v};`), `${pad}}`];
    const close = g.media.map((_, i) => "  ".repeat(g.media.length - 1 - i) + "}");
    return [...open, ...body, ...close].join("\n");
  });
  return { code: blocks.join("\n\n") + (blocks.length ? "\n" : ""), unknown };
}

// ---- CSS -> Tailwind ------------------------------------------------------------------------------------
export type CssToTwOptions = { rem: number; arbitrary: boolean; tolerance: number; output: "classes" | "apply" };

const PSEUDO_RE = /(::?[a-z-]+(?:\([^)]*\))?)$/i;

/** Split ".card:hover::before" into the base selector and the variants it implies. */
function selectorVariants(sel: string): { base: string; variants: string[]; unknown: boolean } {
  let base = sel.trim();
  const variants: string[] = [];
  let unknown = false;
  for (;;) {
    const m = PSEUDO_RE.exec(base);
    if (!m) break;
    const v = pseudoToVariant(m[1].toLowerCase());
    if (!v) {
      if (/^:not\(|^:nth-child\(/i.test(m[1])) {
        variants.unshift(`[&${m[1].replace(/\s/g, "_")}]`);
      } else unknown = true;
      if (!/^:not\(|^:nth-child\(/i.test(m[1])) break;
    } else variants.unshift(v);
    base = base.slice(0, -m[1].length);
  }
  return { base: base || sel, variants, unknown };
}

export function cssToTailwind(input: string, o: CssToTwOptions): { code: string; unmatched: string[] } {
  const nodes = parseCss(input);
  const order: string[] = [];
  const bySel = new Map<string, string[]>();
  const unmatched: string[] = [];
  const add = (sel: string, cls: string) => {
    if (!bySel.has(sel)) bySel.set(sel, []), order.push(sel);
    const list = bySel.get(sel)!;
    if (!list.includes(cls)) list.push(cls);
  };
  const visit = (n: CssNode, media: string[], parentSel: string | null) => {
    if (n.kind === "at") {
      let v: string | null = null;
      if (n.name === "media") v = mediaToVariant(n.prelude, o.rem);
      else if (n.name === "supports") v = `supports-[${n.prelude.replace(/^\(|\)$/g, "").replace(/\s+/g, "_")}]`;
      if (!v) {
        unmatched.push(`@${n.name} ${n.prelude}`);
        return;
      }
      for (const c of n.children) visit(c, [...media, v], parentSel);
      if (n.decls.length && parentSel !== null) visit({ kind: "rule", selector: "&", decls: n.decls, children: [] }, [...media, v], parentSel);
      return;
    }
    const sels = splitSelectors(n.selector || "");
    for (const raw of sels.length ? sels : [""]) {
      const full = parentSel !== null ? (raw.includes("&") ? raw.replace(/&/g, parentSel) : `${parentSel} ${raw}`) : raw;
      const { base, variants, unknown } = selectorVariants(full);
      if (unknown) unmatched.push(`${full} (selector)`);
      for (const d of n.decls) {
        const r = declToTw(d.prop, d.value, o);
        if (r.unmatched) unmatched.push(`${d.prop}: ${d.value}${base ? `  (${base})` : ""}`);
        for (const cls of r.classes) add(base, [...media, ...variants, cls].join(":"));
      }
      for (const c of n.children) visit(c, media, full);
    }
  };
  for (const n of nodes) visit(n, [], null);
  const lines: string[] = [];
  for (const sel of order) {
    const cls = bySel.get(sel)!.join(" ");
    if (!sel) lines.push(cls);
    else if (o.output === "apply") lines.push(`${sel} {\n  @apply ${cls};\n}`);
    else lines.push(`/* ${sel} */\n${cls}`);
  }
  return { code: lines.join("\n\n") + (lines.length ? "\n" : ""), unmatched };
}
