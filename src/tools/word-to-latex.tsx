"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, FileDrop, PaneHeader, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { PANDOC_BYTES, loadPandoc, nextFrame } from "./_latex/pandoc";

type To = "latex" | "markdown";

export default function WordToLatex({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [to, setTo] = useState<To>("latex");
  const [standalone, setStandalone] = useState(true);
  const [media, setMedia] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{ text: string; media: Record<string, Blob> } | null>(null);
  const [zip, setZip] = useState<Blob | null>(null);

  async function run(f = file) {
    if (!f) return;
    setErr(null);
    setOut(null);
    setZip(null);
    setBusy(true);
    try {
      const p = await loadPandoc((x) => setProgress(x));
      setLoaded(true);
      setProgress(null);
      await nextFrame();
      const from = /\.odt$/i.test(f.name) ? "odt" : "docx";
      const name = `input.${from}`;
      const r = await p.convert({ from, to, standalone, "input-files": [name], ...(media ? { "extract-media": "." } : {}) }, null, { [name]: f });
      if (!r.stdout.trim()) throw new Error(r.stderr || t.noOutput);
      const mediaFiles = media ? (r.mediaFiles ?? {}) : {};
      setOut({ text: r.stdout, media: mediaFiles });
      if (Object.keys(mediaFiles).length) {
        const JSZip = (await import("jszip")).default;
        const z = new JSZip();
        z.file(to === "latex" ? "main.tex" : "document.md", r.stdout);
        for (const [k, b] of Object.entries(mediaFiles)) z.file(k.replace(/^\.\//, ""), b);
        setZip(await z.generateAsync({ type: "blob" }));
      }
    } catch (e) {
      setErr(fmt(t.failed, { msg: e instanceof Error ? e.message : String(e) }));
      setProgress(null);
    }
    setBusy(false);
  }

  const ext = to === "latex" ? "tex" : "md";
  const nMedia = out ? Object.keys(out.media).length : 0;

  return (
    <div className="space-y-4">
      <FileDrop
        c={c}
        accept=".docx,.odt"
        hint={t.dropHint}
        onFiles={(fs) => {
          setFile(fs[0] ?? null);
          setOut(null);
          if (fs[0] && loaded) void run(fs[0]);
        }}
      />
      {file && (
        <p className="text-sm text-text-secondary" dir="auto">
          {file.name} ({formatBytes(file.size)})
        </p>
      )}
      <Controls>
        <Segmented label={t.output} showLabel value={to} onChange={setTo} options={[{ value: "latex", label: "LaTeX" }, { value: "markdown", label: "Markdown" }]} />
        <Check label={t.standalone} v={standalone} set={setStandalone} />
        <Check label={t.media} v={media} set={setMedia} />
        <Button type="button" variant="primary" isLoading={busy} disabled={!file} onClick={() => void run()}>
          {loaded ? t.convert : fmt(t.loadAndConvert, { size: formatBytes(PANDOC_BYTES) })}
        </Button>
      </Controls>
      {progress != null && (
        <p className="text-sm text-text-secondary" role="status">
          {fmt(t.downloading, { pct: Math.round(progress * 100), size: formatBytes(PANDOC_BYTES) })}
        </p>
      )}
      <ErrorText msg={err} />
      {out && (
        <div>
          <PaneHeader label={nMedia ? fmt(t.resultMedia, { n: nMedia }) : t.result}>
            {zip && <DownloadButton data={zip} filename="document.zip" c={c} label={t.downloadZip} />}
            <DownloadButton data={out.text} filename={`document.${ext}`} c={c} />
            <CopyButton text={out.text} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field min-h-96 bg-surface-section" dir="ltr" spellCheck={false} value={out.text} aria-label={t.result} />
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
