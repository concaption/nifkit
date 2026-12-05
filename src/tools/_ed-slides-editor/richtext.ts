// Rich text: pure model operations on paragraphs/runs (character offsets where each paragraph break counts
// as one character) and the DOM bridge for the contentEditable editor (HTML build, parse back, caret offsets).
import { fontStack, type Para, type Run, type TextBody } from "./model";
import { LINE, bulletLabels, paraIndent, paraSize } from "./geometry";

export type RunStyle = Omit<Run, "text">;
const STYLE_KEYS = ["b", "i", "u", "s", "size", "color", "font"] as const;

export function styleOf(r: Run | RunStyle | undefined): RunStyle {
  const o: RunStyle = {};
  if (!r) return o;
  for (const k of STYLE_KEYS) {
    const v = (r as Run)[k];
    if (v !== undefined && v !== false && v !== null) (o as Record<string, unknown>)[k] = v;
  }
  return o;
}

const sameStyle = (a: RunStyle, b: RunStyle) => STYLE_KEYS.every((k) => (a[k] ?? false) === (b[k] ?? false));

export function mergeRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && sameStyle(styleOf(last), styleOf(r))) last.text += r.text;
    else out.push({ ...r });
  }
  const nonEmpty = out.filter((r) => r.text);
  return nonEmpty.length ? nonEmpty : out.slice(0, 1).map((r) => ({ ...r, text: "" }));
}

export function paraLen(p: Para) {
  return p.runs.reduce((a, r) => a + r.text.length, 0);
}
export function totalLen(paras: Para[]) {
  return paras.reduce((a, p) => a + paraLen(p), 0) + Math.max(0, paras.length - 1);
}
export function textOf(paras: Para[]) {
  return paras.map((p) => p.runs.map((r) => r.text).join("")).join("\n");
}

function clonePara(p: Para): Para {
  return { ...p, runs: p.runs.map((r) => ({ ...r })), end: p.end ? { ...p.end } : undefined };
}

/** Split runs of a paragraph so that a boundary exists at local offset k. */
function splitAt(p: Para, k: number) {
  let pos = 0;
  for (let i = 0; i < p.runs.length; i++) {
    const r = p.runs[i];
    const len = r.text.length;
    if (k > pos && k < pos + len) {
      p.runs.splice(i, 1, { ...r, text: r.text.slice(0, k - pos) }, { ...r, text: r.text.slice(k - pos) });
      return;
    }
    pos += len;
  }
}

/** Locate paragraph index and local offset for a global offset. */
export function locate(paras: Para[], off: number) {
  let pos = 0;
  for (let i = 0; i < paras.length; i++) {
    const len = paraLen(paras[i]);
    if (off <= pos + len) return { pi: i, k: Math.max(0, off - pos) };
    pos += len + 1;
  }
  const last = paras.length - 1;
  return { pi: last, k: paraLen(paras[last]) };
}

/** Style at a caret: the run just before it (or the paragraph's end style when empty). */
export function styleAt(paras: Para[], off: number): RunStyle {
  const { pi, k } = locate(paras, off);
  const p = paras[pi];
  if (!p) return {};
  let pos = 0;
  let found: Run | undefined;
  for (const r of p.runs) {
    if (!r.text) continue;
    if (k > pos && k <= pos + r.text.length) {
      found = r;
      break;
    }
    if (k === 0 && pos === 0) {
      found = r;
      break;
    }
    pos += r.text.length;
  }
  return styleOf(found ?? p.runs[p.runs.length - 1] ?? p.end);
}

/** Expand a collapsed caret to the word around it. */
export function wordAt(paras: Para[], off: number): [number, number] {
  const t = textOf(paras);
  let a = off,
    b = off;
  while (a > 0 && /[\p{L}\p{N}_'-]/u.test(t[a - 1])) a--;
  while (b < t.length && /[\p{L}\p{N}_'-]/u.test(t[b])) b++;
  return [a, b];
}

/** Apply a run style patch to [start, end). A collapsed range on a word applies to the word; otherwise to the paragraph's end style. */
export function applyRunPatch(paras0: Para[], start: number, end: number, patch: Partial<RunStyle>): Para[] {
  const paras = paras0.map(clonePara);
  if (start === end) {
    const [a, b] = wordAt(paras, start);
    if (a < b) return applyRunPatch(paras0, a, b, patch);
    const { pi } = locate(paras, start);
    const p = paras[pi];
    p.end = { ...(p.end ?? {}), ...patch };
    if (!paraLen(p)) p.runs = [{ ...styleOf(p.runs[0]), ...patch, text: "" }];
    return paras;
  }
  let pos = 0;
  paras.forEach((p) => {
    const len = paraLen(p);
    const a = Math.max(0, start - pos),
      b = Math.min(len, end - pos);
    if (b > a || (len === 0 && start <= pos && end > pos)) {
      splitAt(p, a);
      splitAt(p, b);
      let q = 0;
      p.runs = p.runs.map((r) => {
        const inside = q >= a && q + r.text.length <= b && (r.text.length > 0 || len === 0);
        q += r.text.length;
        return inside ? cleanRun({ ...r, ...patch }) : r;
      });
      if (b >= len) p.end = { ...(p.end ?? {}), ...patch };
      p.runs = mergeRuns(p.runs);
    }
    pos += len + 1;
  });
  return paras;
}

function cleanRun<T extends RunStyle>(r: T): T {
  for (const k of ["b", "i", "u", "s"] as const) if (!r[k]) delete r[k];
  return r;
}

/** Apply a run patch to everything (used when a whole object is selected). */
export function applyRunAll(tb: TextBody, patch: Partial<RunStyle>): TextBody {
  return {
    ...tb,
    paras: tb.paras.map((p) => ({ ...p, runs: p.runs.map((r) => cleanRun({ ...r, ...patch })), end: cleanRun({ ...(p.end ?? {}), ...patch }) })),
  };
}

export function applyParaPatch(paras0: Para[], start: number, end: number, patch: Partial<Para> | ((p: Para) => Partial<Para>)): Para[] {
  const a = locate(paras0, start).pi,
    b = locate(paras0, end).pi;
  return paras0.map((p, i) => (i >= a && i <= b ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p));
}

export function deleteRange(paras0: Para[], start: number, end: number): Para[] {
  if (end <= start) return paras0.map(clonePara);
  const paras = paras0.map(clonePara);
  const A = locate(paras, start),
    B = locate(paras, end);
  const pa = paras[A.pi],
    pb = paras[B.pi];
  splitAt(pa, A.k);
  splitAt(pb, B.k);
  const keepA: Run[] = [];
  let q = 0;
  for (const r of pa.runs) {
    if (q + r.text.length <= A.k) keepA.push(r);
    q += r.text.length;
  }
  const keepB: Run[] = [];
  q = 0;
  for (const r of pb.runs) {
    if (q >= B.k) keepB.push(r);
    q += r.text.length;
  }
  const style = styleOf(pa.runs[0] ?? pa.end);
  const merged: Para = { ...pa, runs: mergeRuns([...keepA, ...keepB].length ? [...keepA, ...keepB] : [{ ...style, text: "" }]), end: pb.end ?? pa.end };
  return [...paras.slice(0, A.pi), merged, ...paras.slice(B.pi + 1)];
}

/** Insert text (may contain newlines = new paragraphs) at off, styled like the text before the caret. */
export function insertText(paras0: Para[], off: number, text: string, style?: RunStyle): Para[] {
  const paras = paras0.map(clonePara);
  const st = style ?? styleAt(paras, off);
  const { pi, k } = locate(paras, off);
  const p = paras[pi];
  splitAt(p, k);
  const before: Run[] = [],
    after: Run[] = [];
  let q = 0;
  for (const r of p.runs) {
    (q < k ? before : after).push(r);
    q += r.text.length;
  }
  const lines = text.split(/\r\n|\r|\n/);
  const out: Para[] = [];
  lines.forEach((ln, i) => {
    const runs: Run[] = [];
    if (i === 0) runs.push(...before);
    if (ln) runs.push({ ...st, text: ln });
    if (i === lines.length - 1) runs.push(...after);
    out.push({ ...p, runs: mergeRuns(runs.length ? runs : [{ ...st, text: "" }]), end: i === lines.length - 1 ? p.end : { ...st } });
  });
  return [...paras.slice(0, pi), ...out, ...paras.slice(pi + 1)];
}

export function splitParagraph(paras: Para[], off: number): Para[] {
  return insertText(paras, off, "\n");
}

// ---------------- DOM bridge ----------------

const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function runCss(r: RunStyle): Record<string, string> {
  const deco = [r.u ? "underline" : "", r.s ? "line-through" : ""].filter(Boolean).join(" ");
  return {
    fontWeight: r.b ? "700" : "400",
    fontStyle: r.i ? "italic" : "normal",
    textDecoration: deco || "none",
    fontSize: `${r.size ?? 18}px`,
    color: r.color ?? "#000000",
    fontFamily: fontStack(r.font),
  };
}

const kebab = (k: string) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
const cssText = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([k, v]) => `${kebab(k)}:${v}`)
    .join(";");

export function paraCss(p: Para, label: string): { style: Record<string, string>; vars: Record<string, string> } {
  const size = paraSize(p);
  const ind = paraIndent(p);
  const first = styleOf(p.runs.find((r) => r.text) ?? p.runs[0] ?? p.end);
  return {
    style: {
      textAlign: p.align === "justify" ? "justify" : p.align ?? "left",
      lineHeight: String(LINE * (p.lineHeight ?? 1)),
      fontSize: `${size}px`,
      paddingLeft: `${ind.text}px`,
      fontFamily: fontStack(first.font),
    },
    vars: label ? { "--bx": `${ind.bullet}px`, "--bs": `${size}px`, "--bc": first.color ?? "#000", "--bf": fontStack(first.font) } : {},
  };
}

/** HTML for the editable: one div per paragraph (data-pp keeps paragraph props), one span per run (data-r keeps run style). */
export function buildHtml(paras: Para[]): string {
  const labels = bulletLabels(paras);
  return paras
    .map((p, i) => {
      const { style, vars } = paraCss(p, labels[i]);
      const pp = { align: p.align, bullet: p.bullet, level: p.level, lineHeight: p.lineHeight, end: p.end ?? styleOf(p.runs[0]) };
      const runs = p.runs.filter((r) => r.text);
      const inner = runs.length ? runs.map((r) => `<span data-r="${escHtml(JSON.stringify(styleOf(r)))}" style="${escHtml(cssText(runCss(r)))}">${escHtml(r.text)}</span>`).join("") : "<br>";
      return `<div class="sle-p" dir="auto" data-pp="${escHtml(JSON.stringify(pp))}"${labels[i] ? ` data-b="${escHtml(labels[i])}"` : ""} style="${escHtml(cssText({ ...style, ...vars }))}">${inner}</div>`;
    })
    .join("");
}

function readJson<T>(el: Element | null, key: string): T | null {
  const v = el?.getAttribute(key);
  if (!v) return null;
  try {
    return JSON.parse(v) as T;
  } catch {
    return null;
  }
}

type PP = { align?: Para["align"]; bullet?: Para["bullet"]; level?: number; lineHeight?: number; end?: RunStyle };

/** Top-level paragraph elements (and loose inline content grouped into virtual paragraphs). */
function paraGroups(root: HTMLElement): Node[][] {
  const groups: Node[][] = [];
  let loose: Node[] | null = null;
  root.childNodes.forEach((n) => {
    const block = n.nodeType === 1 && /^(DIV|P)$/.test((n as Element).tagName);
    if (block) {
      loose = null;
      groups.push([n]);
    } else {
      if (!loose) {
        loose = [];
        groups.push(loose);
      }
      loose.push(n);
    }
  });
  return groups;
}

function textNodesIn(nodes: Node[]): Text[] {
  const out: Text[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) out.push(n as Text);
    else n.childNodes.forEach(walk);
  };
  nodes.forEach(walk);
  return out;
}

/** Read paragraphs back from the editable DOM. */
export function parseEditable(root: HTMLElement, fallback: Para): Para[] {
  const paras: Para[] = [];
  let prev: PP = { align: fallback.align, bullet: fallback.bullet, level: fallback.level, lineHeight: fallback.lineHeight, end: fallback.end ?? styleOf(fallback.runs[0]) };
  for (const g of paraGroups(root)) {
    const el = g.length === 1 && g[0].nodeType === 1 ? (g[0] as HTMLElement) : null;
    const pp = (el && readJson<PP>(el, "data-pp")) || prev;
    prev = pp;
    const runs: Run[] = [];
    for (const t of textNodesIn(g)) {
      if (!t.data) continue;
      let st: RunStyle | null = null;
      let extra: RunStyle = {};
      for (let a: Node | null = t.parentNode; a && a !== root && a !== el; a = a.parentNode) {
        const e = a as HTMLElement;
        if (e.nodeType !== 1) continue;
        if (!st) st = readJson<RunStyle>(e, "data-r");
        const tag = e.tagName;
        if (tag === "B" || tag === "STRONG") extra = { ...extra, b: true };
        if (tag === "I" || tag === "EM") extra = { ...extra, i: true };
        if (tag === "U") extra = { ...extra, u: true };
      }
      runs.push({ ...(st ?? pp.end ?? {}), ...extra, text: t.data.replace(/ /g, " ") });
    }
    paras.push({ runs: mergeRuns(runs.length ? runs : [{ ...(pp.end ?? {}), text: "" }]), align: pp.align, bullet: pp.bullet, level: pp.level, lineHeight: pp.lineHeight, end: pp.end });
  }
  return paras.length ? paras : [{ ...fallback, runs: [{ ...(fallback.end ?? styleOf(fallback.runs[0])), text: "" }] }];
}

/** Global character offset of a DOM point inside the editable. */
export function pointToOffset(root: HTMLElement, node: Node, off: number): number {
  const groups = paraGroups(root);
  let base = 0;
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const texts = textNodesIn(g);
    const len = texts.reduce((a, t) => a + t.data.length, 0);
    const inGroup = g.some((n) => n === node || n.contains(node));
    if (inGroup) {
      if (node.nodeType === 3) {
        let q = 0;
        for (const t of texts) {
          if (t === node) return base + q + Math.min(off, t.data.length);
          q += t.data.length;
        }
      }
      // element point: count text before child[off]
      const r = document.createRange();
      r.setStart(node, off);
      let q = 0;
      for (const t of texts) {
        if (r.comparePoint(t, 0) >= 0) return base + q;
        q += t.data.length;
      }
      return base + len;
    }
    base += len + 1;
  }
  if (node === root) {
    let b = 0;
    for (let gi = 0; gi < Math.min(off, groups.length); gi++) b += textNodesIn(groups[gi]).reduce((a, t) => a + t.data.length, 0) + 1;
    return Math.max(0, b - (off >= groups.length && groups.length ? 1 : 0));
  }
  return base;
}

export function offsetToPoint(root: HTMLElement, off: number): [Node, number] {
  const groups = paraGroups(root);
  let base = 0;
  for (const g of groups) {
    const texts = textNodesIn(g);
    const len = texts.reduce((a, t) => a + t.data.length, 0);
    if (off <= base + len) {
      let q = base;
      for (const t of texts) {
        if (off <= q + t.data.length) return [t, off - q];
        q += t.data.length;
      }
      const host = g[0].nodeType === 1 ? g[0] : root;
      return [host, 0];
    }
    base += len + 1;
  }
  return [root, root.childNodes.length];
}

export function getSelOffsets(root: HTMLElement): [number, number] | null {
  const sel = typeof window !== "undefined" ? window.getSelection() : null;
  if (!sel || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null;
  const a = pointToOffset(root, r.startContainer, r.startOffset);
  const b = pointToOffset(root, r.endContainer, r.endOffset);
  return a <= b ? [a, b] : [b, a];
}

export function setSelOffsets(root: HTMLElement, a: number, b = a) {
  const sel = window.getSelection();
  if (!sel) return;
  const [n1, o1] = offsetToPoint(root, a);
  const [n2, o2] = offsetToPoint(root, b);
  const r = document.createRange();
  r.setStart(n1, o1);
  r.setEnd(n2, o2);
  sel.removeAllRanges();
  sel.addRange(r);
}
