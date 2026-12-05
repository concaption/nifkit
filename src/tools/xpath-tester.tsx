"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, ErrorText, Field, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";

const XML = `<?xml version="1.0"?>
<library xmlns:dc="http://purl.org/dc/elements/1.1/">
  <book id="b1" year="1965" available="true">
    <dc:title>Dune</dc:title>
    <author>Frank Herbert</author>
    <price currency="USD">9.99</price>
  </book>
  <book id="b2" year="1949">
    <dc:title>Nineteen Eighty-Four</dc:title>
    <author>George Orwell</author>
    <price currency="EUR">7.50</price>
  </book>
  <book id="b3" year="1813" available="true">
    <dc:title>Pride and Prejudice</dc:title>
    <author>Jane Austen</author>
    <price currency="USD">4.25</price>
  </book>
</library>`;
const HTML = `<!doctype html>
<html><body>
  <nav><a href="/">Home</a> <a href="/docs" class="active">Docs</a></nav>
  <main>
    <h1>Products</h1>
    <ul id="list">
      <li data-sku="A1">Desk lamp <span class="price">$24</span></li>
      <li data-sku="B7" class="sale">Chair <span class="price">$89</span></li>
      <li data-sku="C3">Shelf <span class="price">$45</span></li>
    </ul>
  </main>
</body></html>`;

const EX_XML: [string, string][] = [
  ["all", "//book"],
  ["attr", "//book[@available='true']/@id"],
  ["text", "//book[price > 5]/author/text()"],
  ["ns", "//dc:title"],
  ["count", "count(//book)"],
  ["sum", "sum(//price[@currency='USD'])"],
  ["last", "//book[last()]/dc:title"],
  ["contains", "//author[contains(., 'Orwell')]/.."],
];
const EX_HTML: [string, string][] = [
  ["links", "//a/@href"],
  ["class", "//li[contains(@class,'sale')]"],
  ["text", "//span[@class='price']/text()"],
  ["count", "count(//li)"],
  ["nth", "//ul[@id='list']/li[2]"],
];

type Hit = { kind: string; name: string; value: string; path: string };

function pathOf(n: Node): string {
  const parts: string[] = [];
  let cur: Node | null = n;
  while (cur && cur.nodeType !== 9) {
    if (cur.nodeType === 2) {
      parts.unshift("@" + (cur as Attr).name);
      cur = (cur as Attr).ownerElement;
      continue;
    }
    if (cur.nodeType === 1) {
      const el = cur as Element;
      let i = 1,
        total = 0;
      for (const s of Array.from(el.parentNode?.childNodes ?? [])) {
        if (s.nodeType === 1 && (s as Element).nodeName === el.nodeName) {
          total++;
          if (s === el) i = total;
        }
      }
      const nm = el.namespaceURI === "http://www.w3.org/1999/xhtml" ? el.localName : el.nodeName;
      parts.unshift(total > 1 ? `${nm}[${i}]` : nm);
    } else if (cur.nodeType === 3) parts.unshift("text()");
    else if (cur.nodeType === 8) parts.unshift("comment()");
    cur = cur.parentNode;
  }
  return "/" + parts.join("/");
}

export default function XpathTester({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"xml" | "html">("xml");
  const [doc, setDoc] = useState(XML);
  const [expr, setExpr] = useState("//book[price > 5]/author/text()");
  const dd = useDeferredValue(doc),
    de = useDeferredValue(expr);
  const res = useMemo(() => {
    if (!de.trim()) return { hits: [] as Hit[] };
    const d = new DOMParser().parseFromString(dd, mode === "xml" ? "application/xml" : "text/html");
    const pe = mode === "xml" && d.getElementsByTagName("parsererror")[0];
    if (pe) return { err: fmt(t.parseError, { msg: (pe.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 200) }) };
    // namespace resolver: prefixes declared anywhere in the document, plus "x" for a default namespace
    const ns = new Map<string, string>();
    if (mode === "xml")
      for (const el of Array.from(d.getElementsByTagName("*")))
        for (const a of Array.from(el.attributes)) {
          if (a.name.startsWith("xmlns:")) ns.set(a.name.slice(6), a.value);
          else if (a.name === "xmlns" && !ns.has("x")) ns.set("x", a.value);
        }
    const resolver = (p: string | null) => (p ? ns.get(p) ?? null : null);
    try {
      const r = d.evaluate(de, d, resolver, XPathResult.ANY_TYPE, null);
      if (r.resultType === XPathResult.NUMBER_TYPE) return { scalar: String(r.numberValue), type: "number" };
      if (r.resultType === XPathResult.STRING_TYPE) return { scalar: r.stringValue, type: "string" };
      if (r.resultType === XPathResult.BOOLEAN_TYPE) return { scalar: String(r.booleanValue), type: "boolean" };
      const hits: Hit[] = [];
      const ser = new XMLSerializer();
      for (let n = r.iterateNext(); n && hits.length < 2000; n = r.iterateNext()) {
        if (n.nodeType === 1) hits.push({ kind: t.k_element, name: n.nodeName, value: mode === "html" ? (n as Element).outerHTML : ser.serializeToString(n), path: pathOf(n) });
        else if (n.nodeType === 2) hits.push({ kind: t.k_attr, name: (n as Attr).name, value: (n as Attr).value, path: pathOf(n) });
        else if (n.nodeType === 3 || n.nodeType === 4) hits.push({ kind: t.k_text, name: "#text", value: n.nodeValue ?? "", path: pathOf(n) });
        else if (n.nodeType === 8) hits.push({ kind: t.k_comment, name: "#comment", value: n.nodeValue ?? "", path: pathOf(n) });
        else hits.push({ kind: t.k_other, name: n.nodeName, value: n.textContent ?? "", path: pathOf(n) });
      }
      return { hits, ns: [...ns] };
    } catch (e) {
      return { err: fmt(t.exprError, { msg: e instanceof Error ? e.message : String(e) }) };
    }
  }, [dd, de, mode, t]);
  const examples = mode === "xml" ? EX_XML : EX_HTML;
  const all = "hits" in res && res.hits ? res.hits.map((h) => h.value).join("\n") : "scalar" in res ? res.scalar ?? "" : "";
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.docType}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setDoc(m === "xml" ? XML : HTML);
            setExpr(m === "xml" ? EX_XML[0][1] : EX_HTML[0][1]);
          }}
          options={[
            { value: "xml", label: "XML" },
            { value: "html", label: "HTML" },
          ]}
        />
        <Field label={t.expression} htmlFor="xp-e" className="min-w-0 flex-1 basis-72">
          <input id="xp-e" className="field font-mono" dir="ltr" spellCheck={false} value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="//item[@id='1']" />
        </Field>
        <Select label={t.examples} value="" placeholder={t.pick} onChange={setExpr} options={examples.map(([id, x]) => ({ value: x, label: t["ex_" + id], description: x }))} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={mode === "xml" ? t.xmlDoc : t.htmlDoc} htmlFor="xp-d">
            <Button size="sm" variant="ghost" disabled={!doc} onClick={() => setDoc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="xp-d" className="code-field min-h-80" dir="ltr" spellCheck={false} value={doc} onChange={(e) => setDoc(e.target.value)} />
          {"ns" in res && res.ns && res.ns.length > 0 && (
            <p className="mt-2 text-xs text-text-tertiary" dir="ltr">
              <span dir="auto">{t.namespaces}</span> {res.ns.map(([p, u]) => `${p} = ${u}`).join(" · ")}
            </p>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <PaneHeader label={"hits" in res && res.hits ? fmt(t.matches, { n: res.hits.length }) : t.result}>
            <CopyButton text={all} c={c} />
          </PaneHeader>
          <ErrorText msg={"err" in res ? res.err : null} />
          {"scalar" in res && (
            <div className="panel">
              <Badge>{res.type}</Badge>
              <p className="mt-2 break-all font-mono text-lg text-text-primary" dir="ltr">{res.scalar}</p>
            </div>
          )}
          {"hits" in res && res.hits && res.hits.length === 0 && <p className="panel text-sm text-text-secondary">{t.noMatch}</p>}
          {"hits" in res && res.hits && res.hits.length > 0 && (
            <ul className="max-h-[32rem] space-y-2 overflow-auto">
              {res.hits.map((h, i) => (
                <li key={i} className="rounded-xl border border-border bg-surface-card p-3">
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="brand">{h.kind}</Badge>
                    <code className="break-all font-mono text-text-tertiary" dir="ltr">{h.path}</code>
                  </div>
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[12.5px] text-text-primary" dir="ltr">{h.value}</pre>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{mode === "xml" ? t.nsNote : t.htmlNote}</p>
    </div>
  );
}
