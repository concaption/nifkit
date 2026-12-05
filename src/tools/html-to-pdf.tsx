"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Print } from "@/components/icons";
import { Check, Controls, DownloadButton, Field, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { TextInput } from "./_developer-3/TextInput";

const SAMPLE = `<!doctype html>
<html>
<head>
  <title>Invoice 1042</title>
  <style>
    body { font-family: system-ui, sans-serif; color: #1f2937; }
    h1 { color: #ea580c; margin-bottom: 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 8px; text-align: left; }
    .total { font-weight: 700; text-align: right; }
  </style>
</head>
<body>
  <h1>Invoice 1042</h1>
  <p>Issued 3 December 2026</p>
  <table>
    <tr><th>Item</th><th>Qty</th><th>Price</th></tr>
    <tr><td>Design work</td><td>10 h</td><td>800.00</td></tr>
    <tr><td>Hosting</td><td>1</td><td>40.00</td></tr>
  </table>
  <p class="total">Total: 840.00</p>
</body>
</html>`;

/** Remove scripts, event handlers, frames and javascript: URLs. Returns a full HTML document. */
function sanitize(html: string, blockRemote: boolean, pageCss: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, noscript, iframe, frame, frameset, object, embed, applet, base, portal, meta[http-equiv]").forEach((n) => n.remove());
  if (blockRemote) doc.querySelectorAll("link").forEach((n) => n.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const a of [...el.attributes]) {
      const name = a.name.toLowerCase();
      const v = a.value.replace(/[\s\u0000-\u001f]/g, "").toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(a.name);
      else if (["href", "src", "action", "formaction", "xlink:href", "srcset", "poster", "data"].includes(name) && /^(javascript|vbscript|data:text\/html)/.test(v)) el.removeAttribute(a.name);
    }
  });
  doc.querySelectorAll("form").forEach((f) => f.removeAttribute("action"));
  const head = doc.head;
  if (blockRemote) {
    const csp = doc.createElement("meta");
    csp.setAttribute("http-equiv", "Content-Security-Policy");
    csp.setAttribute("content", "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; media-src data: blob:");
    head.prepend(csp);
  }
  const style = doc.createElement("style");
  style.textContent = pageCss;
  head.append(style);
  return "<!doctype html>\n" + doc.documentElement.outerHTML;
}

const SIZES: Record<string, [number, number]> = { A4: [210, 297], Letter: [215.9, 279.4], Legal: [215.9, 355.6], A3: [297, 420], A5: [148, 210] };

export default function HtmlToPdf({ t, c }: ToolProps) {
  const [html, setHtml] = useState(SAMPLE);
  const [name, setName] = useState("document");
  const [size, setSize] = useState("A4");
  const [orient, setOrient] = useState<"portrait" | "landscape">("portrait");
  const [margin, setMargin] = useState("15");
  const [bg, setBg] = useState(true);
  const [blockRemote, setBlockRemote] = useState(true);
  const [deferred, setDeferred] = useState(html);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const id = setTimeout(() => setDeferred(html), 300);
    return () => clearTimeout(id);
  }, [html]);

  const [w, h] = SIZES[size];
  const pw = orient === "portrait" ? w : h;
  const css = `@page { size: ${size} ${orient}; margin: ${margin}mm; }
html { ${bg ? "-webkit-print-color-adjust: exact; print-color-adjust: exact;" : ""} }
@media screen { html { background: #f3f4f6; } body { box-sizing: border-box; background: #fff; max-width: ${pw}mm; min-height: 100vh; margin: 0 auto; padding: ${margin}mm; box-shadow: 0 1px 4px rgba(0,0,0,.15); } }
img, svg, video { max-width: 100%; }`;
  const doc = useMemo(() => sanitize(deferred, blockRemote, css), [deferred, blockRemote, css]);

  const print = () => {
    const win = frame.current?.contentWindow;
    if (!win) return;
    const title = win.document.title;
    win.document.title = name.trim() || "document";
    win.focus();
    win.print();
    win.document.title = title;
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.pageSize} value={size} onChange={setSize} containerClassName="w-36" options={Object.keys(SIZES).map((k) => ({ value: k, label: k }))} />
        <Field label={t.orientation}>
          <Segmented
            value={orient}
            onChange={setOrient}
            label={t.orientation}
            options={[
              { value: "portrait", label: t.portrait },
              { value: "landscape", label: t.landscape },
            ]}
          />
        </Field>
        <Select
          label={t.margins}
          value={margin}
          onChange={setMargin}
          containerClassName="w-40"
          options={[
            { value: "0", label: t.none },
            { value: "10", label: fmt(t.mm, { n: 10 }) },
            { value: "15", label: fmt(t.mm, { n: 15 }) },
            { value: "20", label: fmt(t.mm, { n: 20 }) },
            { value: "25", label: fmt(t.mm, { n: 25 }) },
          ]}
        />
        <div className="w-full sm:w-48">
          <label className="label" htmlFor="h2p-name">
            {t.fileName}
          </label>
          <input id="h2p-name" className="field" value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
        </div>
        <Check label={t.background} v={bg} set={setBg} />
        <Check label={t.blockRemote} v={blockRemote} set={setBlockRemote} />
      </Controls>
      <p className="text-xs text-text-tertiary">{t.howTo}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <TextInput
            id="h2p-html"
            value={html}
            set={setHtml}
            c={c}
            mono
            label={t.html}
            openLabel={t.openFile}
            accept=".html,.htm,.xhtml,.svg,.txt,text/html"
            className="min-h-[36rem]"
            placeholder="<h1>Hello</h1>"
            example={SAMPLE}
            exampleLabel={t.example}
            onFile={(f) => setName(f.name.replace(/\.[^.]+$/, ""))}
            actions={<DownloadButton data={doc} filename={`${name.trim() || "document"}.html`} c={c} label={t.saveHtml} type="text/html;charset=utf-8" />}
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.preview}>
            <Button size="sm" className="gap-1.5" onClick={print} disabled={!html.trim()}>
              <Print size={15} aria-hidden="true" />
              {t.savePdf}
            </Button>
          </PaneHeader>
          <iframe ref={frame} title={t.preview} sandbox="allow-same-origin allow-modals" srcDoc={doc} className="h-[36rem] w-full rounded-xl border border-border bg-white" />
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
