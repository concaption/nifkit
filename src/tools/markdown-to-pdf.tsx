"use client";
import { useEffect, useState } from "react";
import { Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, MoreOptions, DownloadButton, FileDrop, PaneHeader, baseName, type ToolProps } from "./kit";
import { HtmlPreview, printHtml } from "./_pdf-2/ui";
import { markdownCss, type Theme } from "./_pdf-2/css";
import { PAPERS, escapeHtml, paperById, sanitizeHtml } from "./_pdf-2/util";

const SAMPLE = `# Project notes

Write **Markdown** here and print it as a *styled PDF*.

## Features

- Headings, lists and [links](https://example.com)
- Tables, code blocks and quotes
- [x] Task lists

| Item | Qty |
|------|-----|
| Apples | 3 |
| Pears | 5 |

> Tip: put \`<!-- pagebreak -->\` on its own line to start a new page.

\`\`\`js
console.log("hello");
\`\`\`
`;

export default function MarkdownToPdf({ t, c }: ToolProps) {
  const [md, setMd] = useState(SAMPLE);
  const [name, setName] = useState("document");
  const [theme, setTheme] = useState<Theme>("clean");
  const [size, setSize] = useState<number | null>(11);
  const [paper, setPaper] = useState("a4");
  const [landscape, setLandscape] = useState(false);
  const [margin, setMargin] = useState<number | null>(18);
  const [breaks, setBreaks] = useState(false);
  const [html, setHtml] = useState("");

  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      const { marked } = await import("marked");
      const src = md.replace(/^\s*(<!--\s*pagebreak\s*-->|\\pagebreak|\\newpage)\s*$/gim, '\n<div class="page-break"></div>\n');
      const body = sanitizeHtml(await marked.parse(src, { gfm: true, breaks }));
      if (live) setHtml(body);
    }, 200);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [md, breaks]);

  const p = paperById(paper);
  const pageCss = `@page{size:${landscape ? p.h : p.w}pt ${landscape ? p.w : p.h}pt;margin:${margin ?? 18}mm}`;
  const title = (md.match(/^#\s+(.+)$/m)?.[1] ?? name).trim();
  const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${markdownCss(theme, size ?? 11, pageCss)}</style></head><body dir="auto">${html}</body></html>`;

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.theme}
          value={theme}
          onChange={(v) => setTheme(v as Theme)}
          containerClassName="w-40"
          options={[
            { value: "clean", label: t.clean },
            { value: "serif", label: t.serif },
            { value: "github", label: "GitHub" },
            { value: "compact", label: t.compact },
          ]}
        />
        <Select label={t.paper} value={paper} onChange={setPaper} containerClassName="w-32" options={PAPERS.filter((x) => ["a3", "a4", "a5", "letter", "legal"].includes(x.id)).map((x) => ({ value: x.id, label: x.name }))} />
        <NumberField label={t.size} value={size} onChange={setSize} min={7} max={20} suffix="pt" className="w-36" />
        <MoreOptions c={c} className="w-full">
          <NumberField label={t.margin} value={margin} onChange={setMargin} min={0} max={50} suffix="mm" className="w-36" />
          <Check label={t.landscape} v={landscape} set={setLandscape} />
          <Check label={t.lineBreaks} v={breaks} set={setBreaks} />
        </MoreOptions>
      </Controls>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" className="gap-1.5" disabled={!html} onClick={() => printHtml(doc)}>
          <Print size={16} aria-hidden="true" />
          {t.print}
        </Button>
        <span className="text-sm text-text-secondary">{t.printHint}</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label="Markdown" htmlFor="md-in">
            <Button type="button" size="sm" variant="ghost" disabled={!md} onClick={() => setMd("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea
            id="md-in"
            className="code-field h-[26rem] sm:h-[34rem]"
            value={md}
            onChange={(e) => setMd(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && html && (e.preventDefault(), printHtml(doc))}
            spellCheck={false}
            dir="auto"
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.preview}>
            <DownloadButton data={doc} filename={`${name}.html`} type="text/html" c={c} label="HTML" />
          </PaneHeader>
          <HtmlPreview html={doc} title={t.preview} />
        </div>
      </div>
      <FileDrop
        c={c}
        compact
        accept=".md,.markdown,.mdown,.txt,text/markdown,text/plain"
        hint={t.loadFile}
        onFiles={async (f) => {
          setMd(await f[0].text());
          setName(baseName(f[0].name));
        }}
      />
    </div>
  );
}
