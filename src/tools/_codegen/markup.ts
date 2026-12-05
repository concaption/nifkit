// HTML / SVG -> JSX. Markup is parsed by the browser (DOMParser / <template>), turned into a small tree,
// then printed as JSX with React attribute names, style objects, self-closing tags and safe text.
// Used by html-to-jsx, svg-to-jsx and svg-to-react-native.
import { camel } from "./naming";

export type MNode = { t: "el"; name: string; attrs: [string, string][]; kids: MNode[] } | { t: "text"; v: string } | { t: "comment"; v: string };

/** Parse an HTML fragment (or a full document) with the browser's own parser. */
export function parseHtml(src: string): MNode[] {
  const full = /^\s*(<!doctype|<html[\s>])/i.test(src);
  if (full) {
    const doc = new DOMParser().parseFromString(src, "text/html");
    return [convert(doc.documentElement)].filter(Boolean) as MNode[];
  }
  const tpl = document.createElement("template");
  tpl.innerHTML = src;
  return Array.from(tpl.content.childNodes).map(convert).filter(Boolean) as MNode[];
}

/** Parse SVG as XML so element and attribute case is kept. Throws the parser's message on bad XML. */
export function parseSvg(src: string): MNode[] {
  const clean = src.replace(/^\s*<\?xml[^>]*>/, "").replace(/<!DOCTYPE[^>]*>/i, "");
  const doc = new DOMParser().parseFromString(clean, "image/svg+xml");
  const err = doc.getElementsByTagName("parsererror")[0];
  if (err) throw new Error((err.textContent ?? "XML error").split("\n").filter(Boolean)[0]);
  return Array.from(doc.childNodes).map(convert).filter(Boolean) as MNode[];
}

function convert(n: Node): MNode | null {
  if (n.nodeType === 1) {
    const e = n as Element;
    const kids = e instanceof HTMLTemplateElement ? Array.from(e.content.childNodes) : Array.from(e.childNodes);
    return { t: "el", name: e.tagName.includes(":") || e.namespaceURI === "http://www.w3.org/2000/svg" ? e.tagName : e.tagName.toLowerCase(), attrs: Array.from(e.attributes).map((a) => [a.name, a.value]), kids: kids.map(convert).filter(Boolean) as MNode[] };
  }
  if (n.nodeType === 3) return { t: "text", v: n.nodeValue ?? "" };
  if (n.nodeType === 8) return { t: "comment", v: n.nodeValue ?? "" };
  return null;
}

// ---- attribute names ----------------------------------------------------------------------------------
const HTML_ATTRS: Record<string, string> = Object.fromEntries(
  "acceptCharset accessKey allowFullScreen autoCapitalize autoComplete autoCorrect autoFocus autoPlay autoSave cellPadding cellSpacing charSet classID colSpan contentEditable contextMenu controlsList crossOrigin dateTime encType enterKeyHint fetchPriority formAction formEncType formMethod formNoValidate formTarget frameBorder hrefLang httpEquiv imageSizes imageSrcSet inputMode isMap itemID itemProp itemRef itemScope itemType keyParams keyType marginHeight marginWidth maxLength mediaGroup minLength noModule noValidate playsInline readOnly referrerPolicy rowSpan spellCheck srcDoc srcLang srcSet tabIndex useMap"
    .split(" ")
    .map((n) => [n.toLowerCase(), n]),
);
Object.assign(HTML_ATTRS, { class: "className", for: "htmlFor", "accept-charset": "acceptCharset", "http-equiv": "httpEquiv" });

const SVG_KEEP_CASE = new Set("viewBox preserveAspectRatio gradientUnits gradientTransform patternUnits patternContentUnits patternTransform clipPathUnits maskUnits maskContentUnits markerUnits markerWidth markerHeight refX refY spreadMethod stdDeviation baseFrequency numOctaves filterUnits primitiveUnits textLength lengthAdjust startOffset pathLength attributeName repeatCount calcMode keyTimes keySplines keyPoints tableValues kernelMatrix kernelUnitLength targetX targetY edgeMode diffuseConstant specularConstant specularExponent surfaceScale pointsAtX pointsAtY pointsAtZ limitingConeAngle xChannelSelector yChannelSelector".split(" "));
const BOOLEAN_ATTRS = new Set("allowfullscreen async autofocus autoplay checked controls default defer disabled formnovalidate hidden inert ismap itemscope loop multiple muted nomodule novalidate open playsinline readonly required reversed selected".split(" "));

/** React prop name for an attribute. */
export function jsxAttrName(name: string, svg: boolean): string {
  if (name.startsWith("data-") || name.startsWith("aria-")) return name;
  if (name === "class") return "className";
  if (name === "for") return "htmlFor";
  if (name === "xlink:href") return "xlinkHref";
  if (name.startsWith("xlink:")) return "xlink" + name[6].toUpperCase() + name.slice(7);
  if (name === "xml:space") return "xmlSpace";
  if (name === "xml:lang") return "xmlLang";
  if (name === "xmlns:xlink") return "xmlnsXlink";
  if (/^on[a-z]+$/.test(name)) return "on" + name[2].toUpperCase() + name.slice(3);
  if (svg || name.includes("-")) {
    if (SVG_KEEP_CASE.has(name)) return name;
    if (name.includes("-") || name.includes(":")) return camel(name.replace(":", "-"));
  }
  return HTML_ATTRS[name.toLowerCase()] ?? name;
}

/** "color: red; font-size: 12px" -> [["color", "red"], ["fontSize", "12px"]] */
export function styleEntries(style: string): [string, string][] {
  const out: [string, string][] = [];
  for (const part of style.split(/;(?![^(]*\))/)) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const prop = part.slice(0, i).trim();
    const val = part.slice(i + 1).trim();
    if (!prop) continue;
    out.push([cssPropToJs(prop), val]);
  }
  return out;
}

export function cssPropToJs(prop: string) {
  if (prop.startsWith("--")) return prop;
  const p = prop.toLowerCase();
  if (p.startsWith("-ms-")) return "ms" + camel(p.slice(4)).replace(/^./, (c) => c.toUpperCase());
  if (p.startsWith("-")) return camel(p.slice(1)).replace(/^./, (c) => c.toUpperCase());
  return p.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

const UNITLESS = new Set("animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth".split(" "));
/** Unitless CSS property (React adds no "px"); vendor prefixes are ignored. Custom properties count as unitless. */
export const isUnitless = (jsProp: string) => jsProp.startsWith("--") || UNITLESS.has(jsProp.replace(/^(Webkit|Moz|ms|O)(?=[A-Z])/, "").replace(/^./, (c) => c.toLowerCase()));

/** JS literal for a style value: numbers stay numbers ("12px" -> 12 when asked), everything else a string. */
export function styleValue(jsProp: string, v: string, pxToNumber: boolean, q = '"'): string {
  if (/^-?\d+(\.\d+)?$/.test(v) && (isUnitless(jsProp) || v === "0")) return v;
  if (pxToNumber && /^-?\d+(\.\d+)?px$/.test(v) && !isUnitless(jsProp)) return v.slice(0, -2);
  return quoteJs(v, q);
}

export function quoteJs(s: string, q = '"') {
  return q + s.replace(/\\/g, "\\\\").replace(new RegExp(q, "g"), "\\" + q).replace(/\n/g, "\\n") + q;
}

const VOID = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));

export type JsxOptions = {
  indent: string;
  svg: boolean; // svg-mode attribute naming
  selfCloseEmpty: boolean;
  pxToNumber: boolean;
  quote: '"' | "'";
  /** Rename tags (react-native-svg). Return null to drop the element (and children). */
  tag?: (name: string) => string | null;
  /** Rewrite / drop attributes: return null to drop. Gets the React prop name. */
  attr?: (el: string, name: string, value: string) => [string, string | { expr: string }] | null;
  /** Extra attribute text appended to the root element (e.g. "{...props}"). */
  rootExtra?: string;
  keepComments: boolean;
};

const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/\{/g, "&#123;").replace(/\}/g, "&#125;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u00a0/g, "&nbsp;");

function attrText(name: string, value: string | { expr: string }, q: '"' | "'"): string {
  if (typeof value === "object") return `${name}={${value.expr}}`;
  if (!value.includes(q) && !value.includes("\n")) return `${name}=${q}${value}${q}`;
  const other = q === '"' ? "'" : '"';
  if (!value.includes(other) && !value.includes("\n")) return `${name}=${other}${value}${other}`;
  return `${name}={${quoteJs(value, q)}}`;
}

/** Print nodes as JSX. Multiple top-level nodes are wrapped in a fragment. */
export function toJsx(nodes: MNode[], o: JsxOptions, depth = 0): string {
  const els = trimWs(nodes);
  const roots = els.filter((n) => n.t === "el" || (n.t === "text" && n.v.trim()) || (n.t === "comment" && o.keepComments));
  if (roots.length > 1) {
    const inner = roots.map((n) => printNode(n, o, depth + 1, false)).filter(Boolean).join("\n");
    return `${o.indent.repeat(depth)}<>\n${inner}\n${o.indent.repeat(depth)}</>`;
  }
  return roots.map((n) => printNode(n, o, depth, true)).join("\n");
}

function trimWs(nodes: MNode[]): MNode[] {
  return nodes.filter((n) => !(n.t === "text" && !n.v.trim() && nodes.length > 1));
}

function printNode(n: MNode, o: JsxOptions, depth: number, isRoot: boolean, pre = false): string {
  const pad = o.indent.repeat(depth);
  if (n.t === "comment") return o.keepComments ? `${pad}{/* ${n.v.trim().replace(/\*\//g, "* /")} */}` : "";
  if (n.t === "text") {
    if (pre) return escText(n.v);
    const v = n.v.replace(/\s+/g, " ");
    if (!v.trim()) return "";
    return pad + escText(v.trim());
  }
  const tag = o.tag ? o.tag(n.name) : n.name;
  if (tag === null) return "";
  const attrs: string[] = [];
  for (const [rawName, rawValue] of n.attrs) {
    let name = jsxAttrName(rawName, o.svg || n.name === "svg");
    let value: string | { expr: string } = rawValue;
    if (name === "style") {
      const entries = styleEntries(rawValue);
      value = { expr: `{ ${entries.map(([k, v]) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : quoteJs(k, o.quote)}: ${styleValue(k, v, o.pxToNumber, o.quote)}`).join(", ")} }` };
    } else if (/^on[A-Z]/.test(name) && !o.attr) {
      value = { expr: `() => { ${rawValue.trim().replace(/;?\s*$/, ";")} }` };
    } else if (BOOLEAN_ATTRS.has(rawName.toLowerCase()) && (rawValue === "" || rawValue.toLowerCase() === rawName.toLowerCase())) {
      attrs.push(name);
      continue;
    } else if (name === "value" && !o.svg && (n.name === "input" || n.name === "textarea" || n.name === "select")) name = "defaultValue";
    else if (name === "checked" && !o.svg) name = "defaultChecked";
    if (o.attr) {
      const r = o.attr(n.name, name, typeof value === "string" ? value : rawValue);
      if (!r) continue;
      if (name !== "style" || typeof r[1] !== "string") [name, value] = r;
    }
    attrs.push(attrText(name, value, o.quote));
  }
  if (isRoot && o.rootExtra) attrs.push(o.rootExtra);
  const open = attrs.length ? `<${tag} ${attrs.join(" ")}` : `<${tag}`;
  const isPre = pre || n.name === "pre" || n.name === "textarea";
  // <style> / <script> bodies go in as template literals.
  if ((n.name === "style" || n.name === "script") && n.kids.length) {
    const text = n.kids.map((k) => (k.t === "text" ? k.v : "")).join("");
    return `${pad}${open}>{\`${text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")}\`}</${tag}>`;
  }
  const kids = isPre ? n.kids : trimWs(n.kids);
  const printed = kids.map((k) => printNode(k, o, depth + 1, false, isPre)).filter((s) => s !== "");
  if (!printed.length) {
    if (VOID.has(n.name) || o.selfCloseEmpty || o.svg) return `${pad}${open} />`;
    return `${pad}${open}></${tag}>`;
  }
  if (isPre) return `${pad}${open}>${printed.join("")}</${tag}>`;
  // Single short text child stays on one line.
  if (printed.length === 1 && kids[0].t === "text" && printed[0].trim().length + open.length < 90) return `${pad}${open}>${printed[0].trim()}</${tag}>`;
  return `${pad}${open}>\n${printed.join("\n")}\n${pad}</${tag}>`;
}

/** Walk and count elements by name (for notes, e.g. unsupported tags). */
export function collect(nodes: MNode[], pred: (n: Extract<MNode, { t: "el" }>) => boolean, acc: string[] = []): string[] {
  for (const n of nodes) {
    if (n.t !== "el") continue;
    if (pred(n)) acc.push(n.name);
    collect(n.kids, pred, acc);
  }
  return acc;
}

/** Remove editor metadata, comments and namespaced attributes (Inkscape, Sketch, Illustrator). */
export function cleanSvg(nodes: MNode[]): MNode[] {
  const out: MNode[] = [];
  for (const n of nodes) {
    if (n.t === "comment") continue;
    if (n.t === "text") {
      out.push(n);
      continue;
    }
    if (n.name.includes(":") || n.name === "metadata") continue;
    out.push({
      ...n,
      attrs: n.attrs.filter(([k]) => !/^(xmlns:(?!xlink)|sodipodi:|inkscape:|sketch:|data-name$|xml:space$|enable-background$|version$)/.test(k)),
      kids: cleanSvg(n.kids),
    });
  }
  return out;
}
