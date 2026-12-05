"use client";
import { useEffect, useState } from "react";
import { Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, DownloadButton, ErrorText, FileDrop, baseName, fmt, type ToolProps } from "./kit";
import { markdownCss } from "./_pdf-2/css";
import { FileCard } from "./_pdf-2/file";
import { HtmlPreview, Progress, printHtml } from "./_pdf-2/ui";
import { sampleDocx } from "./_pdf/sample";
import { PAPERS, escapeHtml, paperById, sanitizeHtml } from "./_pdf-2/util";

type Section = { w: number; h: number; top: number; right: number; bottom: number; left: number } | null;

/** Page size and margins of the first section, in points (from twips). */
async function readSection(buf: ArrayBuffer): Promise<Section> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) return null;
  const sz = xml.match(/<w:pgSz\b[^>]*>/)?.[0] ?? "";
  const mar = xml.match(/<w:pgMar\b[^>]*>/)?.[0] ?? "";
  const num = (tag: string, a: string) => +(tag.match(new RegExp(`w:${a}="(-?\\d+)"`))?.[1] ?? NaN) / 20;
  const w = num(sz, "w"),
    h = num(sz, "h");
  if (!w || !h) return null;
  return { w, h, top: num(mar, "top") || 72, right: num(mar, "right") || 72, bottom: num(mar, "bottom") || 72, left: num(mar, "left") || 72 };
}

export default function DocxToPdf({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [body, setBody] = useState("");
  const [warnings, setWarnings] = useState(0);
  const [section, setSection] = useState<Section>(null);
  const [paper, setPaper] = useState("doc");
  const [margin, setMargin] = useState<number | null>(null);
  const [font, setFont] = useState<"clean" | "serif">("serif");
  const [size, setSize] = useState<number | null>(11);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = async (f: File) => {
    setFile(f);
    setBody("");
    setErr("");
    setBusy(true);
    try {
      if (!/\.docx$/i.test(f.name) && f.type !== "application/vnd.openxmlformats-officedocument.wordprocessingml.document") throw new Error("type");
      const buf = await f.arrayBuffer();
      const mammoth = await import("mammoth");
      const res = await mammoth.convertToHtml({ arrayBuffer: buf }, { styleMap: ["p[style-name='Title'] => h1.title:fresh", "p[style-name='Subtitle'] => p.subtitle:fresh", "u => u", "strike => s"] });
      setBody(sanitizeHtml(res.value));
      setWarnings(res.messages.filter((m) => m.type === "warning").length);
      const s = await readSection(buf).catch(() => null);
      setSection(s);
      setPaper(s ? "doc" : "a4");
      setMargin(s ? Math.round((Math.min(s.left, s.top) / 72) * 25.4) : 20);
    } catch (e) {
      setErr(e instanceof Error && e.message === "type" ? t.onlyDocx : t.failed);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!section && paper === "doc") setPaper("a4");
  }, [section, paper]);

  const pw = paper === "doc" && section ? section.w : paperById(paper).w;
  const ph = paper === "doc" && section ? section.h : paperById(paper).h;
  const pageCss = `@page{size:${pw}pt ${ph}pt;margin:${margin ?? 20}mm}`;
  const css = markdownCss(font, size ?? 11, pageCss) + `.title{font-size:2.2em;margin-bottom:.2em}.subtitle{font-size:1.2em;color:#59636e}table{width:100%}td p,th p{margin:0}`;
  const name = file ? baseName(file.name) : "document";
  const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(name)}</title><style>${css}</style></head><body dir="auto">${body}</body></html>`;

  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop c={c} accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onFiles={(f) => load(f[0])} hint={t.hint} sample={async () => [await sampleDocx()]} />
      ) : (
        <FileCard c={c} name={file.name} size={file.size} onChange={() => (setFile(null), setBody(""))} />
      )}
      <Progress text={busy ? c.processing : ""} />
      <ErrorText msg={err} />
      {body && (
        <>
          <Controls>
            <Select
              label={t.paper}
              value={paper}
              onChange={setPaper}
              containerClassName="w-52"
              options={[...(section ? [{ value: "doc", label: t.fromDoc }] : []), ...PAPERS.filter((x) => ["a3", "a4", "a5", "letter", "legal"].includes(x.id)).map((x) => ({ value: x.id, label: x.name }))]}
            />
            <NumberField label={t.margin} value={margin} onChange={setMargin} min={0} max={60} suffix="mm" className="w-36" />
            <Select
              label={t.font}
              value={font}
              onChange={(v) => setFont(v as "clean" | "serif")}
              containerClassName="w-36"
              options={[
                { value: "serif", label: t.serif },
                { value: "clean", label: t.sans },
              ]}
            />
            <NumberField label={t.size} value={size} onChange={setSize} min={7} max={20} suffix="pt" className="w-36" />
          </Controls>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" className="gap-1.5" onClick={() => printHtml(doc)}>
              <Print size={16} aria-hidden="true" />
              {t.print}
            </Button>
            <DownloadButton data={doc} filename={`${name}.html`} type="text/html" c={c} label={t.saveHtml} />
            <span className="text-sm text-text-secondary">{t.printHint}</span>
          </div>
          <HtmlPreview html={doc} title={t.preview} />
          <p className="text-xs text-text-tertiary">
            {t.limits}
            {warnings > 0 && ` ${fmt(t.warnings, { n: warnings })}`}
          </p>
        </>
      )}
    </div>
  );
}
