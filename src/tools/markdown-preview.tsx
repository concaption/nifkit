"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Eye, Print } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, CopyButton, DownloadButton, FileDrop, MoreOptions, Segmented, baseName, formatBytes, type ToolProps } from "./kit";
import { PROSE, headings, htmlDocument } from "./_text/md";
import { useMarkdown } from "./_text/useMarkdown";
import { MD_SAMPLE } from "./_text/samples";

function printHtml(doc: string) {
  const f = document.createElement("iframe");
  f.style.position = "fixed";
  f.style.width = "0";
  f.style.height = "0";
  f.style.border = "0";
  f.setAttribute("aria-hidden", "true");
  document.body.appendChild(f);
  const w = f.contentWindow!;
  w.document.open();
  w.document.write(doc);
  w.document.close();
  setTimeout(() => {
    w.focus();
    w.print();
    setTimeout(() => f.remove(), 1000);
  }, 200);
}

export default function MarkdownPreview({ t, c }: ToolProps) {
  const [src, setSrc] = useState("");
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [tab, setTab] = useState<"preview" | "source">("preview");
  const [breaks, setBreaks] = useState(false);
  const [outline, setOutline] = useState(true);
  const [wide, setWide] = useState(false);
  // The reader opens on file drop, paste, the example, or the Preview button, never mid-typing.
  const [open, setOpen] = useState(false);
  const { html } = useMarkdown(src, { breaks, newTab: true });
  const hs = useMemo(() => headings(src).filter((h) => h.level <= 3), [src]);
  const name = file ? baseName(file.name) : "document";

  if (!open)
    return (
      <div className="space-y-4">
        <FileDrop
          accept=".md,.markdown,.mdx,.txt,text/markdown,text/plain"
          c={c}
          hint={t.dropHint}
          sample={() => [new File([MD_SAMPLE], "example.md", { type: "text/markdown" })]}
          sampleLabel={t.example}
          onFiles={async (f) => {
            setFile({ name: f[0].name, size: f[0].size });
            setSrc(await f[0].text());
            setOpen(true);
          }}
        />
        <div>
          <label className="label" htmlFor="md-paste">
            {t.orPaste}
          </label>
          <textarea
            id="md-paste"
            className="code-field min-h-28"
            value={src}
            onChange={(e) => setSrc(e.target.value)}
            onPaste={(e) => {
              if (!src && e.clipboardData.getData("text").includes("\n")) setTimeout(() => setOpen(true), 0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && src.trim()) setOpen(true);
            }}
            spellCheck={false}
            dir="auto"
            placeholder="# Title"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" className="gap-1.5" disabled={!src.trim()} onClick={() => setOpen(true)}>
              <Eye size={15} aria-hidden="true" />
              {t.preview}
            </Button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-3">
        <div className="me-auto min-w-0">
          <div className="truncate text-sm font-medium text-text-primary">{file?.name ?? t.pasted}</div>
          {file && <div className="text-xs text-text-tertiary">{formatBytes(file.size)}</div>}
        </div>
        <Segmented
          label={t.view}
          value={tab}
          onChange={setTab}
          options={[
            { value: "preview", label: t.preview },
            { value: "source", label: t.source },
          ]}
        />
        <MoreOptions c={c} className="basis-full">
          <Check label={t.breaks} v={breaks} set={setBreaks} />
          <Check label={t.outline} v={outline} set={setOutline} />
          <Check label={t.fullWidth} v={wide} set={setWide} />
        </MoreOptions>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setSrc("");
            setFile(null);
            setOpen(false);
          }}
        >
          {c.change}
        </Button>
        <span className="me-auto" />
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printHtml(htmlDocument(html, name))}>
          <Print size={15} aria-hidden="true" />
          {t.print}
        </Button>
        <DownloadButton data={htmlDocument(html, name)} filename={`${name}.html`} type="text/html;charset=utf-8" c={c} label=".html" />
        <CopyButton text={html} c={c} />
      </div>
      {tab === "source" ? (
        <textarea className="code-field min-h-[70vh]" value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} dir="auto" aria-label={t.source} />
      ) : (
        <div className={cn("grid gap-4", outline && hs.length > 1 && "lg:grid-cols-[14rem_minmax(0,1fr)]")}>
          {outline && hs.length > 1 && (
            <nav aria-label={t.outline} className="panel h-fit lg:sticky lg:top-4">
              <ul className="max-h-[70vh] space-y-1 overflow-auto text-sm">
                {hs.map((h, i) => (
                  <li key={i} style={{ paddingInlineStart: `${(h.level - 1) * 12}px` }}>
                    <a href={`#${h.slug}`} className="block truncate rounded-sm px-1 py-0.5 text-text-secondary hover:bg-surface-section hover:text-text-primary">
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <article className="panel p-6 sm:p-10">
            <div className={cn(PROSE, !wide && "mx-auto max-w-3xl", "[&_h1]:scroll-mt-4 [&_h2]:scroll-mt-4 [&_h3]:scroll-mt-4")} dir="auto" dangerouslySetInnerHTML={{ __html: html }} />
          </article>
        </div>
      )}
    </div>
  );
}
