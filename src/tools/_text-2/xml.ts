// XML parsing, structure-aware comparison and canonical pretty-printing for xml-diff.
import type { Change } from "./ui";

export function parseXml(s: string): { doc?: Document; err?: string } {
  const doc = new DOMParser().parseFromString(s, "application/xml");
  const pe = doc.getElementsByTagName("parsererror")[0];
  if (pe) return { err: (pe.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 240) };
  return { doc };
}

export type XmlOpts = { ws: boolean; local: boolean; keyAttr: string; comments: boolean };

const nm = (e: Element, o: XmlOpts) => (o.local ? e.localName : e.nodeName);
function ownText(e: Element, o: XmlOpts) {
  let s = "";
  for (const n of Array.from(e.childNodes)) if (n.nodeType === 3 || n.nodeType === 4) s += n.nodeValue;
  return o.ws ? s.replace(/\s+/g, " ").trim() : s;
}
function attrs(e: Element, o: XmlOpts) {
  const m = new Map<string, string>();
  for (const a of Array.from(e.attributes)) {
    if (a.name === "xmlns" || a.name.startsWith("xmlns:")) continue;
    m.set(o.local ? a.localName : a.name, a.value);
  }
  return m;
}
function short(e: Element) {
  const s = new XMLSerializer().serializeToString(e).replace(/\s+/g, " ");
  return s.length > 200 ? s.slice(0, 200) + "..." : s;
}
function label(e: Element, o: XmlOpts, idx: number, total: number) {
  const k = o.keyAttr && e.getAttribute(o.keyAttr);
  if (k) return `${nm(e, o)}[@${o.keyAttr}="${k}"]`;
  return total > 1 ? `${nm(e, o)}[${idx + 1}]` : nm(e, o);
}

export function compareXml(a: Element, b: Element, o: XmlOpts, path = "", out: Change[] = []): Change[] {
  const here = path || "/" + nm(a, o);
  if (nm(a, o) !== nm(b, o)) {
    out.push({ k: "chg", path: here, a: short(a), b: short(b) });
    return out;
  }
  const aa = attrs(a, o),
    ba = attrs(b, o);
  for (const [k, v] of aa) {
    if (!ba.has(k)) out.push({ k: "del", path: `${here}/@${k}`, a: v });
    else if (ba.get(k) !== v) out.push({ k: "chg", path: `${here}/@${k}`, a: v, b: ba.get(k) });
  }
  for (const [k, v] of ba) if (!aa.has(k)) out.push({ k: "add", path: `${here}/@${k}`, b: v });
  const ta = ownText(a, o),
    tb = ownText(b, o);
  if (ta !== tb) out.push({ k: ta && tb ? "chg" : ta ? "del" : "add", path: `${here}/text()`, a: ta || undefined, b: tb || undefined });
  if (o.comments) {
    const com = (e: Element) => Array.from(e.childNodes).filter((n) => n.nodeType === 8).map((n) => (n.nodeValue ?? "").trim()).join(" | ");
    const ca = com(a),
      cb = com(b);
    if (ca !== cb) out.push({ k: "chg", path: `${here}/comment()`, a: ca, b: cb });
  }
  // group children by key
  const keyed = (e: Element) => {
    const kids = Array.from(e.children);
    const counts = new Map<string, number>();
    for (const k of kids) counts.set(nm(k, o), (counts.get(nm(k, o)) ?? 0) + 1);
    const seen = new Map<string, number>();
    const res = new Map<string, Element>();
    for (const k of kids) {
      const n = nm(k, o);
      const i = seen.get(n) ?? 0;
      seen.set(n, i + 1);
      res.set(label(k, o, i, counts.get(n)!), k);
    }
    return res;
  };
  const ka = keyed(a),
    kb = keyed(b);
  for (const [k, el] of ka) {
    const other = kb.get(k) ?? kb.get(k.replace(/\[1\]$/, "")) ?? (k.endsWith("]") ? undefined : kb.get(k + "[1]"));
    if (!other) out.push({ k: "del", path: `${here}/${k}`, a: short(el) });
    else compareXml(el, other, o, `${here}/${k}`, out);
  }
  for (const [k, el] of kb) {
    if (ka.has(k) || ka.has(k.replace(/\[1\]$/, "")) || (!k.endsWith("]") && ka.has(k + "[1]"))) continue;
    out.push({ k: "add", path: `${here}/${k}`, b: short(el) });
  }
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escA = (s: string) => esc(s).replace(/"/g, "&quot;");

/** Canonical pretty XML: sorted attributes, two-space indent, whitespace-only text dropped. */
export function canonicalXml(e: Element, o: XmlOpts, depth = 0): string {
  const pad = "  ".repeat(depth);
  const at = [...attrs(e, o)].sort((x, y) => x[0].localeCompare(y[0])).map(([k, v]) => ` ${k}="${escA(v)}"`).join("");
  const kids: string[] = [];
  for (const n of Array.from(e.childNodes)) {
    if (n.nodeType === 1) kids.push(canonicalXml(n as Element, o, depth + 1));
    else if (n.nodeType === 3 || n.nodeType === 4) {
      const v = o.ws ? (n.nodeValue ?? "").replace(/\s+/g, " ").trim() : n.nodeValue ?? "";
      if (v.trim()) kids.push("  ".repeat(depth + 1) + esc(v));
    } else if (n.nodeType === 8 && o.comments) kids.push(`${"  ".repeat(depth + 1)}<!--${n.nodeValue}-->`);
  }
  const name = nm(e, o);
  if (!kids.length) return `${pad}<${name}${at}/>`;
  if (kids.length === 1 && !kids[0].trimStart().startsWith("<")) return `${pad}<${name}${at}>${kids[0].trim()}</${name}>`;
  return `${pad}<${name}${at}>\n${kids.join("\n")}\n${pad}</${name}>`;
}
