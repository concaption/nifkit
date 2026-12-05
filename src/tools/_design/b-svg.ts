// SVG helpers for the design pack (group B): parse, optimize, inspect.

export function parseSvg(src: string): { doc: Document; svg: SVGSVGElement } | null {
  if (!src.trim()) return null;
  const doc = new DOMParser().parseFromString(src, "image/svg+xml");
  if (doc.getElementsByTagName("parsererror").length) return null;
  const svg = doc.documentElement as unknown as SVGSVGElement;
  if (!svg || svg.nodeName.toLowerCase() !== "svg") return null;
  return { doc, svg };
}

/** Intrinsic size: width/height attributes, else viewBox, else 300x150. */
export function svgSize(svg: Element): { w: number; h: number; viewBox: number[] | null } {
  const vbAttr = svg.getAttribute("viewBox");
  const vb = vbAttr ? vbAttr.trim().split(/[\s,]+/).map(Number) : null;
  const viewBox = vb && vb.length === 4 && vb.every((n) => Number.isFinite(n)) ? vb : null;
  const num = (a: string | null) => {
    if (!a || a.endsWith("%")) return NaN;
    const v = parseFloat(a);
    if (/em$/.test(a)) return v * 16;
    if (/pt$/.test(a)) return (v * 4) / 3;
    if (/mm$/.test(a)) return (v * 96) / 25.4;
    if (/cm$/.test(a)) return (v * 96) / 2.54;
    if (/in$/.test(a)) return v * 96;
    return v;
  };
  let w = num(svg.getAttribute("width")), h = num(svg.getAttribute("height"));
  if (viewBox) {
    const ar = viewBox[2] / viewBox[3] || 1;
    if (!(w > 0) && h > 0) w = h * ar;
    else if (!(h > 0) && w > 0) h = w / ar;
    else if (!(w > 0) && !(h > 0)) (w = viewBox[2]), (h = viewBox[3]);
  }
  if (!(w > 0)) w = 300;
  if (!(h > 0)) h = 150;
  return { w, h, viewBox };
}

/** Serialize, making sure the root has the SVG namespace (needed for <img> rendering). */
export function serialize(doc: Document) {
  const root = doc.documentElement;
  if (!root.getAttribute("xmlns")) root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(doc);
}

/** Version of the SVG safe to show through <img> (adds xmlns, ensures size). Returns null if invalid. */
export function previewable(src: string): string | null {
  const p = parseSvg(src);
  if (!p) return null;
  const { w, h } = svgSize(p.svg);
  if (!p.svg.getAttribute("width") || p.svg.getAttribute("width")!.endsWith("%")) p.svg.setAttribute("width", String(w));
  if (!p.svg.getAttribute("height") || p.svg.getAttribute("height")!.endsWith("%")) p.svg.setAttribute("height", String(h));
  return serialize(p.doc);
}

export const byteLen = (s: string) => new Blob([s]).size;

export type OptimizeOpts = {
  comments: boolean;
  metadata: boolean;
  editorData: boolean;
  emptyGroups: boolean;
  emptyAttrs: boolean;
  precision: number; // -1 = keep
  whitespace: boolean;
  styles: boolean;
  dimensions: boolean; // drop width/height when viewBox exists
  ids: boolean; // drop unreferenced ids
};

const EDITOR_NS = ["inkscape", "sodipodi", "sketch", "serif", "figma", "adobe", "illustrator", "i", "x", "graph", "a", "dc", "cc", "rdf", "xlink-unused"];
const EDITOR_URIS = /inkscape|sodipodi|bohemiancoding|serif\.com|adobe|purl\.org\/dc|creativecommons|w3\.org\/1999\/02\/22-rdf/;

function roundNums(s: string, p: number) {
  return s.replace(/-?\d*\.\d+(?:e[-+]?\d+)?|-?\d+e[-+]?\d+/gi, (m) => {
    const n = +(+m).toFixed(p);
    let out = String(n);
    if (out.startsWith("0.")) out = out.slice(1);
    else if (out.startsWith("-0.")) out = "-" + out.slice(2);
    return out;
  });
}

function minifyCss(s: string) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}:;,>])\s*/g, "$1")
    .replace(/;}/g, "}")
    .trim();
}

export function optimizeSvg(src: string, o: OptimizeOpts): string {
  const p = parseSvg(src);
  if (!p) throw new Error("invalid");
  const { doc, svg } = p;
  const walker = (n: Node, fn: (n: Node) => void) => {
    for (const ch of Array.from(n.childNodes)) {
      walker(ch, fn);
      fn(ch);
    }
  };
  // Comments, processing instructions, doctype
  for (const ch of Array.from(doc.childNodes)) if (ch !== svg && o.comments) doc.removeChild(ch);
  const usedIds = new Set<string>();
  if (o.ids) {
    const all = svg.outerHTML;
    for (const m of all.matchAll(/url\(\s*['"]?#([^'")\s]+)|href="#([^"]+)"|begin="([^".]+)\./g)) usedIds.add(m[1] || m[2] || m[3]);
  }
  walker(svg, (n) => {
    if (n.nodeType === 8 && o.comments) return n.parentNode?.removeChild(n);
    if (n.nodeType === 7 && o.comments) return n.parentNode?.removeChild(n);
    if (n.nodeType === 3) {
      const parent = n.parentNode as Element | null;
      const inText = parent && /^(text|tspan|textPath|title|desc|style|script)$/i.test(parent.nodeName);
      if (!inText && o.whitespace && !n.textContent!.trim()) return parent?.removeChild(n);
      if (parent?.nodeName.toLowerCase() === "style" && o.styles) n.textContent = minifyCss(n.textContent ?? "");
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const name = el.nodeName.toLowerCase();
    if (o.metadata && name === "metadata") return el.parentNode?.removeChild(el);
    if (o.editorData && (name.includes(":") && EDITOR_NS.includes(name.split(":")[0]))) return el.parentNode?.removeChild(el);
    for (const a of Array.from(el.attributes)) {
      const an = a.name;
      if (o.editorData && an.includes(":") && !an.startsWith("xlink:") && !an.startsWith("xml:") && an !== "xmlns:xlink") {
        if (an.startsWith("xmlns:") ? EDITOR_URIS.test(a.value) : EDITOR_NS.includes(an.split(":")[0])) {
          el.removeAttribute(an);
          continue;
        }
      }
      if (o.editorData && /^data-name$|^enable-background$/.test(an)) {
        el.removeAttribute(an);
        continue;
      }
      if (o.emptyAttrs && a.value.trim() === "" && an !== "alt") {
        el.removeAttribute(an);
        continue;
      }
      if (o.ids && an === "id" && !usedIds.has(a.value)) {
        el.removeAttribute(an);
        continue;
      }
      if (o.styles && an === "style") el.setAttribute("style", minifyCss(a.value));
      if (o.precision >= 0 && /^(d|points|transform|viewBox|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|width|height|offset|stroke-width|font-size|opacity|fill-opacity|stroke-opacity|gradientTransform|patternTransform)$/.test(an)) el.setAttribute(an, roundNums(el.getAttribute(an) ?? "", o.precision));
      if (o.whitespace && (an === "d" || an === "points")) el.setAttribute(an, (el.getAttribute(an) ?? "").replace(/\s+/g, " ").replace(/\s*([a-zA-Z])\s*/g, "$1").replace(/\s?,\s?/g, ",").replace(/ -/g, "-").trim());
    }
    if (o.emptyGroups && (name === "g" || name === "defs") && !el.children.length && !el.textContent?.trim()) return el.parentNode?.removeChild(el);
  });
  // second pass for groups that became empty
  if (o.emptyGroups) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const g of Array.from(svg.querySelectorAll("g,defs"))) if (!g.children.length && !g.textContent?.trim()) (g.remove(), (changed = true));
    }
  }
  if (o.editorData) for (const a of Array.from(svg.attributes)) if (a.name === "version" || a.name === "xml:space" || (a.name === "xmlns:xlink" && !/xlink:/.test(svg.outerHTML.replace(a.name, "")))) svg.removeAttribute(a.name);
  if (o.dimensions && svg.getAttribute("viewBox")) {
    svg.removeAttribute("width");
    svg.removeAttribute("height");
  }
  let out = serialize(doc);
  out = out.replace(/^<\?xml[^>]*>\s*/, "");
  if (o.whitespace) out = out.replace(/>\s+</g, "><").trim();
  return out;
}

export type SvgReport = {
  w: number;
  h: number;
  viewBox: number[] | null;
  widthAttr: string | null;
  heightAttr: string | null;
  elements: [string, number][];
  total: number;
  colors: string[];
  fonts: string[];
  ids: number;
  bytes: number;
  issues: { level: "danger" | "warn"; key: string; detail: string }[];
};

export function inspectSvg(src: string): SvgReport | null {
  const p = parseSvg(src);
  if (!p) return null;
  const { svg } = p;
  const counts = new Map<string, number>();
  const colors = new Set<string>();
  const fonts = new Set<string>();
  const issues: SvgReport["issues"] = [];
  let ids = 0;
  const all = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const colorAttr = /^(fill|stroke|stop-color|flood-color|lighting-color|color)$/;
  const addColor = (v: string) => {
    v = v.trim();
    if (!v || /^(none|inherit|currentcolor|transparent)$/i.test(v) || v.startsWith("url(")) return;
    colors.add(v.toLowerCase());
  };
  for (const el of all) {
    const n = el.nodeName;
    counts.set(n, (counts.get(n) ?? 0) + 1);
    const ln = n.toLowerCase();
    if (ln === "script") issues.push({ level: "danger", key: "script", detail: (el.textContent ?? el.getAttribute("href") ?? "").slice(0, 80) });
    if (ln === "foreignobject") issues.push({ level: "warn", key: "foreignObject", detail: "" });
    if (ln === "iframe" || ln === "embed" || ln === "object") issues.push({ level: "danger", key: "embed", detail: ln });
    for (const a of Array.from(el.attributes)) {
      const an = a.name.toLowerCase();
      if (an.startsWith("on")) issues.push({ level: "danger", key: "handler", detail: `<${n} ${a.name}>` });
      if ((an === "href" || an === "xlink:href" || an === "src") && a.value.trim()) {
        const v = a.value.trim();
        if (/^\s*javascript:/i.test(v)) issues.push({ level: "danger", key: "jsUrl", detail: v.slice(0, 80) });
        else if (/^(https?:)?\/\//i.test(v)) issues.push({ level: "warn", key: "external", detail: v.slice(0, 120) });
        else if (/^data:/i.test(v)) issues.push({ level: "warn", key: "dataUri", detail: v.slice(0, 40) + "..." });
      }
      if (an === "id") ids++;
      if (colorAttr.test(an)) addColor(a.value);
      if (an === "font-family") a.value.split(",").forEach((f) => fonts.add(f.trim().replace(/['"]/g, "")));
      if (an === "style") {
        for (const m of a.value.matchAll(/(?:^|;)\s*(fill|stroke|stop-color|color)\s*:\s*([^;]+)/gi)) addColor(m[2]);
        for (const m of a.value.matchAll(/font-family\s*:\s*([^;]+)/gi)) m[1].split(",").forEach((f) => fonts.add(f.trim().replace(/['"]/g, "")));
        if (/url\(\s*['"]?(https?:)?\/\//i.test(a.value)) issues.push({ level: "warn", key: "external", detail: a.value.slice(0, 120) });
      }
    }
    if (ln === "style") {
      const css = el.textContent ?? "";
      for (const m of css.matchAll(/(?:fill|stroke|stop-color|color)\s*:\s*([^;}]+)/gi)) addColor(m[1]);
      for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) m[1].split(",").forEach((f) => fonts.add(f.trim().replace(/['"]/g, "")));
      if (/@import|url\(\s*['"]?(https?:)?\/\//i.test(css)) issues.push({ level: "warn", key: "external", detail: (css.match(/@import[^;]+|url\([^)]+\)/i)?.[0] ?? "").slice(0, 120) });
    }
  }
  const size = svgSize(svg);
  return {
    ...size,
    widthAttr: svg.getAttribute("width"),
    heightAttr: svg.getAttribute("height"),
    elements: [...counts.entries()].sort((a, b) => b[1] - a[1]),
    total: all.length,
    colors: [...colors].filter(Boolean),
    fonts: [...fonts].filter(Boolean),
    ids,
    bytes: byteLen(src),
    issues,
  };
}

export const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <!-- Sample icon -->
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f97316"/>
      <stop offset="1" stop-color="#ef4444"/>
    </linearGradient>
  </defs>
  <rect x="10" y="10" width="100" height="100" rx="24" fill="url(#g)"/>
  <path d="M38.000 62.000 L54.000 78.000 L84.000 44.000" fill="none" stroke="#ffffff" stroke-width="10.000" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/** Read a dropped file as text. */
export const readText = (f: File) => f.text();

/** Pretty-print XML with 2-space indents. */
export function prettySvg(src: string): string {
  const p = parseSvg(src);
  if (!p) throw new Error("invalid");
  const out: string[] = [];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const attrs = (el: Element) => Array.from(el.attributes).map((a) => ` ${a.name}="${a.value.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`).join("");
  const walk = (n: Node, d: number) => {
    const pad = "  ".repeat(d);
    if (n.nodeType === 8) return out.push(`${pad}<!--${n.textContent}-->`);
    if (n.nodeType === 3) {
      const t = n.textContent!.trim();
      if (t) out.push(pad + esc(t));
      return;
    }
    if (n.nodeType === 4) return out.push(`${pad}<![CDATA[${n.textContent}]]>`);
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const kids = Array.from(el.childNodes).filter((k) => k.nodeType !== 3 || k.textContent!.trim());
    if (!kids.length) return out.push(`${pad}<${el.nodeName}${attrs(el)}/>`);
    if (kids.length === 1 && kids[0].nodeType === 3) return out.push(`${pad}<${el.nodeName}${attrs(el)}>${esc(kids[0].textContent!.trim())}</${el.nodeName}>`);
    out.push(`${pad}<${el.nodeName}${attrs(el)}>`);
    kids.forEach((k) => walk(k, d + 1));
    out.push(`${pad}</${el.nodeName}>`);
  };
  if (!p.svg.getAttribute("xmlns")) p.svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  walk(p.svg, 0);
  return out.join("\n");
}

/** URL-encoded data URI (smaller than base64 for SVG). */
export function svgDataUri(svg: string) {
  const s = svg.replace(/\s+/g, " ").replace(/"/g, "'").replace(/[\r\n%#()<>?[\\\]^`{|}]/g, encodeURIComponent);
  return `data:image/svg+xml,${s}`;
}
