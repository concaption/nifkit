"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Controls, EmptyState, ErrorText, Field, fmt, PaneHeader, Segmented, type ToolProps } from "./kit";

const HTML = `<header class="site-header">
  <h1 id="title">Store</h1>
  <nav>
    <a href="#" class="active">Home</a>
    <a href="#">Shop</a>
    <a href="#" data-new>Sale</a>
  </nav>
</header>
<main>
  <article class="card featured">
    <h2>Desk lamp</h2>
    <p>Warm light, <strong>adjustable</strong> arm.</p>
    <button class="btn btn-primary">Add to cart</button>
  </article>
  <article class="card">
    <h2>Chair</h2>
    <p>Ergonomic and quiet.</p>
    <button class="btn" disabled>Sold out</button>
  </article>
  <ul class="tags">
    <li>office</li><li>lighting</li><li>furniture</li>
  </ul>
</main>`;

const EXAMPLES = [".card h2", "article.featured > p", "nav a:not(.active)", "a[data-new]", "button:disabled", "li:nth-child(odd)", ".card:has(button:disabled)", "h1 + nav, h2 ~ p"];

/** Specificity of one complex selector as [ids, classes, types]. */
function specificity(sel: string): [number, number, number] {
  let s = sel.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, "x");
  let a = 0,
    b = 0,
    c = 0;
  // functional pseudo-classes with selector arguments
  const fn = /:(is|not|has|where|matches|-webkit-any|nth-child|nth-last-child)\(/i;
  for (let m = fn.exec(s); m; m = fn.exec(s)) {
    let depth = 1,
      j = m.index + m[0].length;
    while (j < s.length && depth) {
      if (s[j] === "(") depth++;
      if (s[j] === ")") depth--;
      j++;
    }
    const inner = s.slice(m.index + m[0].length, j - 1);
    const name = m[1].toLowerCase();
    if (name === "where") {
      /* zero */
    } else if (name.startsWith("nth")) {
      b++;
      const of = /\bof\s+(.+)$/i.exec(inner);
      if (of) {
        const best = maxSpec(of[1]);
        a += best[0];
        b += best[1];
        c += best[2];
      }
    } else {
      const best = maxSpec(inner);
      a += best[0];
      b += best[1];
      c += best[2];
    }
    s = s.slice(0, m.index) + " " + s.slice(j);
  }
  s = s.replace(/\[[^\]]*\]/g, () => {
    b++;
    return " ";
  });
  s = s.replace(/::?(before|after|first-line|first-letter)\b|::[\w-]+(\([^)]*\))?/gi, () => {
    c++;
    return " ";
  });
  s = s.replace(/#[\w-]+/g, () => {
    a++;
    return " ";
  });
  s = s.replace(/\.[\w-]+|:[\w-]+(\([^)]*\))?/g, () => {
    b++;
    return " ";
  });
  for (const tok of s.split(/[\s>+~]+/)) if (/^[a-zA-Z][\w-]*$/.test(tok) || /^[\w-]+\|[\w-]+$/.test(tok)) c++;
  return [a, b, c];
}
function splitList(s: string) {
  const out: string[] = [];
  let depth = 0,
    cur = "";
  for (const ch of s) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === "," && !depth) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function maxSpec(list: string): [number, number, number] {
  return splitList(list)
    .map(specificity)
    .reduce((m, x) => (x[0] > m[0] || (x[0] === m[0] && (x[1] > m[1] || (x[1] === m[1] && x[2] > m[2]))) ? x : m), [0, 0, 0] as [number, number, number]);
}

function pathOf(el: Element) {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur.localName !== "html" && cur.localName !== "body") {
    let p = cur.localName;
    if (cur.id) p += "#" + cur.id;
    else if (cur.classList.length) p += "." + [...cur.classList].join(".");
    parts.unshift(p);
    cur = cur.parentElement;
  }
  return parts.join(" > ");
}

const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">`;
const STYLE = `<style>[data-nk-hit]{outline:2px solid #f97316!important;outline-offset:1px;background:rgba(249,115,22,.12)!important}[data-nk-sel]{outline:3px solid #2563eb!important}a,button,input,select,textarea{pointer-events:none}body{font:14px system-ui,sans-serif;margin:12px}</style>`;

export default function CssSelectorTester({ t, c }: ToolProps) {
  const [html, setHtml] = useState(HTML);
  const [sel, setSel] = useState(".card h2");
  const [view, setView] = useState<"preview" | "list">("preview");
  const [picked, setPicked] = useState<number | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const dh = useDeferredValue(html),
    ds = useDeferredValue(sel);

  const res = useMemo(() => {
    const doc = new DOMParser().parseFromString(dh, "text/html");
    if (!ds.trim()) return { els: [] as Element[] };
    try {
      const els = Array.from(doc.body.querySelectorAll(ds));
      return { els, spec: splitList(ds).map((x) => ({ sel: x, spec: specificity(x) })) };
    } catch {
      return { err: fmt(t.invalid, { sel: ds }) };
    }
  }, [dh, ds, t]);

  // preview: rebuild the frame when the HTML changes, re-highlight when the selector changes
  const srcDoc = useMemo(() => `<!doctype html><html><head>${CSP}${STYLE}</head><body>${dh}</body></html>`, [dh]);
  const highlight = () => {
    const d = frame.current?.contentDocument;
    if (!d?.body) return;
    d.querySelectorAll("[data-nk-hit],[data-nk-sel]").forEach((e) => {
      e.removeAttribute("data-nk-hit");
      e.removeAttribute("data-nk-sel");
    });
    if (!ds.trim()) return;
    try {
      const list = Array.from(d.body.querySelectorAll(ds));
      list.forEach((e, i) => {
        e.setAttribute("data-nk-hit", "");
        if (i === picked) {
          e.setAttribute("data-nk-sel", "");
          e.scrollIntoView({ block: "nearest" });
        }
      });
    } catch {
      /* invalid selector is reported above */
    }
  };
  const hl = useRef(highlight);
  hl.current = highlight;
  useEffect(() => {
    hl.current();
  }, [ds, picked, view]);
  useEffect(() => setPicked(null), [ds, dh]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.selector} htmlFor="cs-s" className="min-w-0 flex-1 basis-72">
          <input id="cs-s" className="field font-mono" dir="ltr" spellCheck={false} value={sel} onChange={(e) => setSel(e.target.value)} placeholder="ul > li.active" />
        </Field>
        <Select label={t.examples} value="" placeholder={t.pick} onChange={setSel} options={EXAMPLES.map((x) => ({ value: x, label: x }))} />
      </Controls>
      <ErrorText msg={"err" in res ? res.err : null} />
      {"spec" in res && res.spec && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="brand">{fmt(t.matches, { n: res.els!.length })}</Badge>
          {res.spec.map((s, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2 py-1 text-xs" dir="ltr">
              <code className="font-mono">{s.sel}</code>
              <span className="text-text-tertiary" title={t.specificity}>
                ({s.spec.join(",")})
              </span>
            </span>
          ))}
          <span className="text-xs text-text-tertiary">{t.specHint}</span>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.html} htmlFor="cs-h">
            <Button size="sm" variant="ghost" disabled={!html} onClick={() => setHtml("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="cs-h" className="code-field min-h-96" dir="ltr" spellCheck={false} value={html} onChange={(e) => setHtml(e.target.value)} />
        </div>
        <div className="min-w-0 space-y-2">
          <Segmented label={t.show} value={view} onChange={setView} options={[{ value: "preview", label: t.preview }, { value: "list", label: t.list }]} />
          {view === "preview" ? (
            <iframe ref={frame} title={t.preview} sandbox="allow-same-origin" srcDoc={srcDoc} onLoad={() => hl.current()} className="h-96 w-full rounded-2xl border border-border bg-white" />
          ) : (
            <ul className="max-h-96 space-y-2 overflow-auto">
              {"els" in res && res.els && res.els.length === 0 && <li><EmptyState compact title={t.noMatch} /></li>}
              {"els" in res &&
                res.els?.slice(0, 500).map((el, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => {
                        setPicked(i);
                        setView("preview");
                      }}
                      className="w-full rounded-xl border border-border bg-surface-card p-3 text-start shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
                    >
                      <code className="block break-all font-mono text-xs text-text-tertiary" dir="ltr">{pathOf(el)}</code>
                      <code className="mt-1 block max-h-24 overflow-hidden whitespace-pre-wrap break-all font-mono text-[13px] text-text-primary" dir="ltr">
                        {el.outerHTML.length > 400 ? el.outerHTML.slice(0, 400) + "..." : el.outerHTML}
                      </code>
                    </button>
                  </li>
                ))}
            </ul>
          )}
          <p className="text-xs text-text-tertiary">{t.previewNote}</p>
        </div>
      </div>
    </div>
  );
}
