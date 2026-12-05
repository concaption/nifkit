"use client";
import { useEffect, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Check, Controls, ErrorText, MoreOptions, Output, PaneHeader, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { docxToHtml, htmlDocument, prettyHtml, type DocxHtml, type ImageMode } from "./_docs/docx-read";
import { DocxPicker } from "./_docs/DocxPicker";

export default function DocxToHtml({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [images, setImages] = useState<ImageMode>("embed");
  const [pretty, setPretty] = useState(true);
  const [full, setFull] = useState(false);
  const [styleMap, setStyleMap] = useState("");
  const [res, setRes] = useState<DocxHtml | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [view, setView] = useState<"code" | "preview">("code");

  useEffect(() => {
    setRes(null);
    setErr("");
    if (!file) return;
    let live = true;
    setBusy(true);
    const id = setTimeout(async () => {
      try {
        const r = await docxToHtml(await file.arrayBuffer(), images, styleMap);
        if (live) setRes(r);
      } catch {
        if (live) setErr(t.failed);
      } finally {
        if (live) setBusy(false);
      }
    }, 150);
    return () => ((live = false), clearTimeout(id));
  }, [file, images, styleMap, t]);

  const html = useMemo(() => {
    if (!res) return "";
    const body = pretty ? prettyHtml(res.html) : res.html;
    return full ? htmlDocument(body, file ? baseName(file.name) : "Document") : body;
  }, [res, pretty, full, file]);

  return (
    <div className="space-y-4">
      <DocxPicker file={file} onFile={setFile} c={c} hint={t.hint} />
      <Controls>
        <div className="w-52">
          <Select
            label={t.images}
            value={images}
            onChange={(v) => setImages(v as ImageMode)}
            options={[
              { value: "embed", label: t.imgEmbed },
              { value: "alt", label: t.imgAlt },
              { value: "drop", label: t.imgDrop },
            ]}
          />
        </div>
        <Check label={t.pretty} v={pretty} set={setPretty} />
        <Check label={t.fullDoc} v={full} set={setFull} />
        <MoreOptions c={c} className="w-full">
          <div className="w-full">
            <Textarea label={t.styleMap} value={styleMap} onChange={(e) => setStyleMap(e.target.value)} rows={3} dir="ltr" placeholder="p[style-name='Quote'] => blockquote:fresh" className="font-mono text-[13px]" />
            <p className="mt-1 text-xs text-text-tertiary">{t.styleMapHint}</p>
          </div>
        </MoreOptions>
      </Controls>
      {busy && <p className="text-sm text-text-secondary">{c.processing}</p>}
      <ErrorText msg={err} />
      {res && (
        <>
          <Stats>
            <Stat label={t.statSize} value={`${(html.length / 1024).toFixed(1)} KB`} />
            <Stat label={t.statImages} value={res.images} />
            <Stat label={t.statWarnings} value={res.warnings.length} />
          </Stats>
          <Segmented
            label={t.view}
            value={view}
            onChange={setView}
            options={[
              { value: "code", label: "HTML" },
              { value: "preview", label: t.preview },
            ]}
          />
          {view === "code" ? (
            <Output value={html} c={c} label="HTML" filename={`${file ? baseName(file.name) : "document"}.html`} rows={18} />
          ) : (
            <div>
              <PaneHeader label={t.preview} />
              <iframe title={t.preview} sandbox="" srcDoc={htmlDocument(res.html, "")} className="h-[520px] w-full rounded-xl border border-border bg-white" />
            </div>
          )}
          {res.warnings.length > 0 && (
            <details className="panel text-sm">
              <summary className="cursor-pointer text-text-secondary">{fmt(t.warningsTitle, { n: res.warnings.length })}</summary>
              <ul className="mt-2 list-disc space-y-1 ps-5 text-xs text-text-tertiary">
                {res.warnings.slice(0, 50).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
