"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Wand2 } from "@/components/icons";
import { Controls, DownloadButton, PaneHeader, Segmented, type ToolProps } from "./kit";
import { beautifyCss } from "./_design/a-css";
import { useDebounced } from "./_design/ui";

const PRESETS: Record<string, { html: string; css: string }> = {
  card: {
    html: `<article class="card">\n  <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'%3E%3Crect width='4' height='3' fill='%23c7d2fe'/%3E%3C/svg%3E" alt="">\n  <div class="body">\n    <h2>Mountain cabin</h2>\n    <p>A quiet place with a view of the valley and a fireplace for cold nights.</p>\n    <a class="button" href="#">Book now</a>\n  </div>\n</article>`,
    css: `body {\n  font-family: system-ui, sans-serif;\n  background: #f1f5f9;\n  display: grid;\n  place-items: center;\n  min-height: 100vh;\n  margin: 0;\n}\n\n.card {\n  width: min(340px, 90vw);\n  background: #fff;\n  border-radius: 16px;\n  overflow: hidden;\n  box-shadow: 0 10px 30px rgb(15 23 42 / 0.12);\n}\n\n.card img {\n  display: block;\n  width: 100%;\n  aspect-ratio: 4 / 3;\n  object-fit: cover;\n}\n\n.body {\n  padding: 20px;\n}\n\nh2 {\n  margin: 0 0 8px;\n  font-size: 20px;\n}\n\np {\n  margin: 0 0 16px;\n  color: #475569;\n  line-height: 1.5;\n}\n\n.button {\n  display: inline-block;\n  padding: 10px 18px;\n  border-radius: 10px;\n  background: #4f46e5;\n  color: #fff;\n  text-decoration: none;\n  font-weight: 600;\n}\n\n.button:hover {\n  background: #4338ca;\n}`,
  },
  flex: {
    html: `<nav class="bar">\n  <strong>Brand</strong>\n  <ul>\n    <li>Home</li>\n    <li>Pricing</li>\n    <li>Docs</li>\n  </ul>\n  <button>Sign in</button>\n</nav>`,
    css: `body {\n  margin: 0;\n  font-family: system-ui, sans-serif;\n}\n\n.bar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 16px;\n  padding: 16px 24px;\n  border-bottom: 1px solid #e2e8f0;\n}\n\n.bar ul {\n  display: flex;\n  gap: 20px;\n  list-style: none;\n  margin: 0;\n  padding: 0;\n}\n\nbutton {\n  padding: 8px 14px;\n  border: 1px solid #cbd5e1;\n  border-radius: 8px;\n  background: #fff;\n}`,
  },
  grid: {
    html: `<main class="grid">\n  <div>1</div><div>2</div><div>3</div>\n  <div>4</div><div>5</div><div>6</div>\n</main>`,
    css: `body {\n  margin: 0;\n  padding: 24px;\n  font-family: system-ui, sans-serif;\n}\n\n.grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));\n  gap: 12px;\n}\n\n.grid > div {\n  display: grid;\n  place-items: center;\n  height: 100px;\n  border-radius: 12px;\n  background: #e0e7ff;\n  color: #3730a3;\n  font-size: 24px;\n  font-weight: 700;\n}\n\n.grid > div:nth-child(1) {\n  grid-column: span 2;\n}`,
  },
  animation: {
    html: `<div class="loader"><span></span><span></span><span></span></div>`,
    css: `body {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  background: #0f172a;\n}\n\n.loader {\n  display: flex;\n  gap: 10px;\n}\n\n.loader span {\n  width: 16px;\n  height: 16px;\n  border-radius: 50%;\n  background: #38bdf8;\n  animation: bounce 0.9s ease-in-out infinite;\n}\n\n.loader span:nth-child(2) { animation-delay: 0.15s; }\n.loader span:nth-child(3) { animation-delay: 0.3s; }\n\n@keyframes bounce {\n  0%, 100% { transform: translateY(0); opacity: 0.5; }\n  50% { transform: translateY(-14px); opacity: 1; }\n}`,
  },
  blank: { html: `<h1>Hello</h1>`, css: `h1 {\n  font-family: system-ui, sans-serif;\n  color: #4f46e5;\n}` },
};

const WIDTHS: Record<string, string> = { full: "100%", tablet: "768px", phone: "390px" };

export default function CssPlayground({ t, c }: ToolProps) {
  const [html, setHtml] = useState(PRESETS.card.html);
  const [css, setCss] = useState(PRESETS.card.css);
  const [preset, setPreset] = useState("card");
  const [width, setWidth] = useState<"full" | "tablet" | "phone">("full");
  const dh = useDebounced(html, 250);
  const dc = useDebounced(css, 250);
  // No scripts can run in the preview: the iframe is sandboxed without allow-scripts.
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${dc.replace(/<\/style/gi, "<\\/style")}</style></head><body>${dh}</body></html>`;
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.preset}
          value={preset}
          onChange={(k) => {
            setPreset(k);
            setHtml(PRESETS[k].html);
            setCss(PRESETS[k].css);
          }}
          containerClassName="w-44"
          options={Object.keys(PRESETS).map((k) => ({ value: k, label: t[k] ?? k }))}
        />
        <Segmented label={t.viewport} value={width} onChange={setWidth} options={(["full", "tablet", "phone"] as const).map((v) => ({ value: v, label: t[v] }))} />
        <Button type="button" variant="secondary" className="gap-1.5" onClick={() => setCss(beautifyCss(css, { indent: "  ", selectorPerLine: true, blankLines: true, keepComments: true }))}>
          <Wand2 size={15} aria-hidden="true" />
          {t.formatCss}
        </Button>
        <DownloadButton data={doc} filename="playground.html" type="text/html" c={c} size="md" label={t.downloadHtml} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label="HTML" htmlFor="pg-html" />
          <textarea id="pg-html" className="code-field min-h-64" dir="ltr" spellCheck={false} value={html} onChange={(e) => setHtml(e.target.value)} />
        </div>
        <div className="min-w-0">
          <PaneHeader label="CSS" htmlFor="pg-css" />
          <textarea
            id="pg-css"
            className="code-field min-h-64"
            dir="ltr"
            spellCheck={false}
            value={css}
            onChange={(e) => setCss(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Tab" || e.shiftKey) return;
              e.preventDefault();
              const el = e.currentTarget;
              const s = el.selectionStart;
              const next = css.slice(0, s) + "  " + css.slice(el.selectionEnd);
              setCss(next);
              requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
            }}
          />
        </div>
      </div>
      <div className="min-w-0">
        <PaneHeader label={t.preview} />
        <div className="overflow-auto rounded-2xl border border-border bg-surface-section p-2">
          <iframe title={t.preview} sandbox="" srcDoc={doc} className="mx-auto block h-[480px] rounded-xl border border-border bg-white" style={{ width: WIDTHS[width], maxWidth: width === "full" ? "100%" : undefined }} />
        </div>
        <p className="mt-2 text-xs text-text-tertiary">{t.sandboxNote}</p>
      </div>
    </div>
  );
}
