"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { FileText, X } from "@/components/icons";
import { Check, Controls, DownloadButton, ErrorText, FileDrop, PaneHeader, Panel, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { PANDOC_BYTES, flatName, flattenTexPaths, loadPandoc, nextFrame } from "./_latex/pandoc";
import { TEMPLATES } from "./_latex/templates";

type Fmt = "docx" | "odt";
const TEXT = /\.(tex|ltx|bib|sty|cls|bbl|txt|csl)$/i;

export default function LatexToWord({ t, c }: ToolProps) {
  const [src, setSrc] = useState(TEMPLATES.article.files[0].data as string);
  const [extra, setExtra] = useState<{ name: string; data: Blob | string; size: number }[]>(() => TEMPLATES.article.files.slice(1).map((f) => ({ name: flatName(f.path), data: f.data as string, size: (f.data as string).length })));
  const [to, setTo] = useState<Fmt>("docx");
  const [numbered, setNumbered] = useState(true);
  const [toc, setToc] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; warnings: string[] } | null>(null);
  const bib = extra.filter((f) => /\.bib$/i.test(f.name)).map((f) => f.name);

  async function addFiles(fs: File[]) {
    for (const f of fs) {
      if (/\.(tex|ltx)$/i.test(f.name) && !extra.length && !src.trim()) {
        setSrc(await f.text());
        continue;
      }
      const data = TEXT.test(f.name) ? await f.text() : f;
      setExtra((x) => [...x.filter((y) => y.name !== flatName(f.name)), { name: flatName(f.name), data, size: f.size }]);
    }
  }

  async function run() {
    setErr(null);
    setResult(null);
    setBusy(true);
    try {
      const p = await loadPandoc((f) => setProgress(f));
      setLoaded(true);
      setProgress(null);
      await nextFrame();
      const files: Record<string, Blob | string> = { "main.tex": flattenTexPaths(src) };
      for (const f of extra) files[f.name] = typeof f.data === "string" && /\.tex$/i.test(f.name) ? flattenTexPaths(f.data) : f.data;
      const out = `document.${to}`;
      const r = await p.convert({ from: "latex", to, "input-files": ["main.tex"], "output-file": out, standalone: true, "number-sections": numbered, "table-of-contents": toc, ...(bib.length ? { citeproc: true, bibliography: bib } : {}) }, null, files);
      const blob = r.files[out];
      if (!blob || !blob.size) throw new Error(r.stderr || t.noOutput);
      const warnings = (r.warnings ?? []).map((w) => w.pretty ?? "").filter((w) => w && !/^Loaded |Could not load include file .*\.(sty|cls) /.test(w));
      setResult({ blob: new Blob([blob], { type: to === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/vnd.oasis.opendocument.text" }), name: out, warnings: [...new Set(warnings)] });
    } catch (e) {
      setErr(fmt(t.failed, { msg: e instanceof Error ? e.message : String(e) }));
      setProgress(null);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={t.input} htmlFor="l2w-in">
          <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="l2w-in" className="code-field min-h-80" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} />
      </div>
      <div className="space-y-2">
        <FileDrop c={c} compact multiple accept=".tex,.ltx,.bib,.png,.jpg,.jpeg,.gif,.svg,.pdf,.csl" hint={t.filesHint} onFiles={(fs) => void addFiles(fs)} />
        {extra.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {extra.map((f) => (
              <li key={f.name} className="flex items-center gap-1 rounded-md border border-border bg-surface-card ps-2 text-sm text-text-primary" dir="ltr">
                <FileText size={14} aria-hidden="true" />
                <span>{f.name}</span>
                <span className="text-xs text-text-tertiary">{formatBytes(f.size)}</span>
                <IconButton label={fmt(t.remove, { name: f.name })} size="sm" variant="ghost" onClick={() => setExtra((x) => x.filter((y) => y.name !== f.name))}>
                  <X size={14} aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Controls>
        <Segmented label={t.format} showLabel value={to} onChange={setTo} options={[{ value: "docx", label: t.docx }, { value: "odt", label: t.odt }]} />
        <Check label={t.numbered} v={numbered} set={setNumbered} />
        <Check label={t.toc} v={toc} set={setToc} />
        <Button type="button" variant="primary" isLoading={busy} disabled={!src.trim()} onClick={run}>
          {loaded ? t.convert : fmt(t.loadAndConvert, { size: formatBytes(PANDOC_BYTES) })}
        </Button>
      </Controls>
      <p className="text-xs text-text-tertiary">{bib.length ? fmt(t.citeproc, { files: bib.join(", ") }) : t.noBib}</p>
      {progress != null && (
        <p className="text-sm text-text-secondary" role="status">
          {fmt(t.downloading, { pct: Math.round(progress * 100), size: formatBytes(PANDOC_BYTES) })}
        </p>
      )}
      <ErrorText msg={err} />
      {result && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <DownloadButton data={result.blob} filename={result.name} c={c} variant="primary" size="md" label={fmt(t.download, { name: result.name })} />
            <span className="text-sm text-text-secondary">{formatBytes(result.blob.size)}</span>
          </div>
          {result.warnings.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-text-secondary">{fmt(t.warnings, { n: result.warnings.length })}</summary>
              <ul className="mt-2 space-y-1 font-mono text-xs text-text-tertiary" dir="ltr">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          )}
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
