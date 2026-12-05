// XML parsing (browser DOMParser) and a serializer for pretty-printing / minifying.

export type XmlError = { message: string; line: number | null; col: number | null };

export function parseXml(src: string): { doc: Document | null; error: XmlError | null } {
  const doc = new DOMParser().parseFromString(src, "application/xml");
  const pe = doc.getElementsByTagName("parsererror")[0];
  if (!pe) return { doc, error: null };
  const text = (pe.textContent ?? "").replace(/\s+/g, " ").trim();
  const line = /line(?: number)?\s*(\d+)/i.exec(text);
  const col = /column\s*(\d+)/i.exec(text);
  // Chrome: "This page contains the following errors:error on line 3 at column 7: Opening and ending tag mismatch ... Below is a rendering ..."
  // Firefox: "XML Parsing Error: mismatched tag. Expected: </b>. Location: ... Line Number 3, Column 7: <source>"
  let message = text
    .replace(/^This page contains the following errors:\s*/i, "")
    .replace(/Below is a rendering of the page up to the first error\.?/i, "")
    .replace(/^error on line \d+ at column \d+:\s*/i, "")
    .replace(/^XML Parsing Error:\s*/i, "")
    .replace(/Location:.*$/i, "")
    .trim();
  if (!message) message = text;
  return { doc: null, error: { message, line: line ? Number(line[1]) : null, col: col ? Number(col[1]) : null } };
}

const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;").replace(/\t/g, "&#9;");

/** indent "" means minify. */
export type SerOpts = { indent: string; comments: boolean; selfClose: boolean };

export function serialize(doc: Document, src: string, o: SerOpts) {
  const pretty = o.indent !== "";
  const nl = pretty ? "\n" : "";
  const decl = /^\s*(<\?xml[^?]*\?>)/.exec(src)?.[1];
  const out: string[] = [];
  if (decl) out.push(decl);
  const xs = new XMLSerializer();

  const walk = (node: Node, depth: number) => {
    const pad = pretty ? o.indent.repeat(depth) : "";
    switch (node.nodeType) {
      case Node.ELEMENT_NODE: {
        const el = node as Element;
        const attrs = Array.from(el.attributes)
          .map((a) => ` ${a.name}="${escAttr(a.value)}"`)
          .join("");
        const open = `<${el.nodeName}${attrs}`;
        const kids = Array.from(el.childNodes).filter((k) => !(k.nodeType === Node.TEXT_NODE && !k.nodeValue!.trim()) && (o.comments || k.nodeType !== Node.COMMENT_NODE));
        if (el.getAttribute("xml:space") === "preserve") {
          out.push(pad + xs.serializeToString(el));
          return;
        }
        if (!kids.length) {
          out.push(pad + (o.selfClose ? `${open}/>` : `${open}></${el.nodeName}>`));
          return;
        }
        if (kids.length === 1 && (kids[0].nodeType === Node.TEXT_NODE || kids[0].nodeType === Node.CDATA_SECTION_NODE)) {
          const k = kids[0];
          const inner = k.nodeType === Node.CDATA_SECTION_NODE ? `<![CDATA[${k.nodeValue}]]>` : escText(pretty ? k.nodeValue!.trim() : k.nodeValue!);
          out.push(`${pad}${open}>${inner}</${el.nodeName}>`);
          return;
        }
        out.push(`${pad}${open}>`);
        kids.forEach((k) => walk(k, depth + 1));
        out.push(`${pad}</${el.nodeName}>`);
        return;
      }
      case Node.TEXT_NODE: {
        const v = pretty ? node.nodeValue!.trim().replace(/\s*\n\s*/g, " ") : node.nodeValue!;
        if (v.trim()) out.push(pad + escText(v));
        return;
      }
      case Node.CDATA_SECTION_NODE:
        out.push(`${pad}<![CDATA[${node.nodeValue}]]>`);
        return;
      case Node.COMMENT_NODE:
        if (o.comments) out.push(`${pad}<!--${node.nodeValue}-->`);
        return;
      case Node.PROCESSING_INSTRUCTION_NODE: {
        const pi = node as ProcessingInstruction;
        out.push(`${pad}<?${pi.target} ${pi.data}?>`);
        return;
      }
      case Node.DOCUMENT_TYPE_NODE:
        out.push(pad + xs.serializeToString(node));
        return;
    }
  };
  doc.childNodes.forEach((n) => walk(n, 0));
  return out.join(nl) + (nl ? "\n" : "");
}

export function xmlStats(doc: Document) {
  let elements = 0,
    attributes = 0,
    depth = 0,
    text = 0,
    comments = 0;
  const ns = new Set<string>();
  const walk = (n: Node, d: number) => {
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as Element;
      elements++;
      attributes += Array.from(el.attributes).filter((a) => !a.name.startsWith("xmlns")).length;
      if (el.namespaceURI) ns.add(el.namespaceURI);
      depth = Math.max(depth, d);
    } else if (n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim()) text++;
    else if (n.nodeType === Node.COMMENT_NODE) comments++;
    n.childNodes.forEach((k) => walk(k, d + 1));
  };
  walk(doc, 0);
  return { elements, attributes, depth, text, comments, namespaces: [...ns], root: doc.documentElement?.nodeName ?? "" };
}
