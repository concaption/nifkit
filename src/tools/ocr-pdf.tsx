"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Play, X } from "@/components/icons";
import { Check, Controls, ErrorText, FileResult, MoreOptions, Output, Panel, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, nextFrame, openPdfjs, tryRanges } from "./_pdf/core";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { LANGS, defaultLangs, langOf, recognize, stop, toText, type Progress } from "./_ocr/engine";
import { sampleFile } from "./_ocr/prep";
import { addTextLayer, ocrFont, type OcrWord } from "./_pdf-6/textlayer";
import { buildScanSample } from "./_pdf-6/samples";
import { intlLocale } from "@/lib/i18n";

const MAX_SIDE = 5000;

async function sample() {
  const f = await sampleFile();
  const bmp = await createImageBitmap(f);
  const bytes = await buildScanSample(await loadPdfLib(), [{ bytes: new Uint8Array(await f.arrayBuffer()), w: bmp.width, h: bmp.height }]);
  bmp.close();
  return [new File([bytes as BlobPart], "scanned-note.pdf", { type: "application/pdf" })];
}

type Res = { blob: Blob; text: string; done: number; skipped: number; words: number; conf: number };

export default function OcrPdf({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [locale, setLocale] = useState("en");
  useEffect(() => setLocale(intlLocale(document.documentElement.lang) || navigator.language || "en"), []);
  const [langs, setLangs] = useState<string[] | null>(null);
  const chosen = langs ?? defaultLangs(locale);
  const names = useMemo(() => {
    let dn: Intl.DisplayNames | null = null;
    try {
      dn = new Intl.DisplayNames([locale], { type: "language" });
    } catch {}
    return Object.fromEntries(LANGS.map((l) => [l.code, dn?.of(l.tag) ?? l.code]));
  }, [locale]);
  const [dpi, setDpi] = useState<"150" | "200" | "300">("200");
  const [range, setRange] = useState("");
  const [skipText, setSkipText] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [pct, setPct] = useState(0);
  const [res, setRes] = useState<Res | null>(null);
  const [err, setErr] = useState("");
  const cancelled = useRef(false);

  useEffect(() => setRes(null), [pdf.bytes]);
  useEffect(() => () => void stop(), []);

  const idx = tryRanges(range, pdf.pages || 0);

  const run = async () => {
    if (!pdf.bytes || !idx) return;
    if (!chosen.length) return setErr(t.needLang);
    setErr("");
    setRes(null);
    setBusy(true);
    cancelled.current = false;
    try {
      const lib = await loadPdfLib();
      const out = await lib.PDFDocument.load(pdf.bytes, { ignoreEncryption: true });
      const font = ocrFont(out, lib);
      const doc = await openPdfjs(pdf.bytes);
      const texts: string[] = [];
      let done = 0,
        skipped = 0,
        words = 0,
        confSum = 0;
      for (let k = 0; k < idx.length && !cancelled.current; k++) {
        const n = idx[k] + 1;
        const page = await doc.getPage(n);
        if (skipText) {
          const tc = await page.getTextContent();
          const chars = tc.items.reduce((s, i) => s + ("str" in i ? i.str.trim().length : 0), 0);
          if (chars > 20) {
            skipped++;
            page.cleanup();
            continue;
          }
        }
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(+dpi / 72, MAX_SIDE / Math.max(base.width, base.height));
        const vp = page.getViewport({ scale });
        const cv = document.createElement("canvas");
        cv.width = Math.floor(vp.width);
        cv.height = Math.floor(vp.height);
        const g = cv.getContext("2d")!;
        g.fillStyle = "#fff";
        g.fillRect(0, 0, cv.width, cv.height);
        setStatus(fmt(t.rendering, { n, total: idx.length, i: k + 1 }));
        await page.render({ canvasContext: g, viewport: vp }).promise;
        const r = await recognize(cv, { langs: chosen, layout: "auto", straighten: false }, (p: Progress) => {
          setStatus(p.phase === "read" ? fmt(t.reading, { i: k + 1, total: idx.length }) : p.phase === "lang" ? fmt(t.statusLang, { pct: Math.round(p.p * 100) }) : p.phase === "core" ? t.statusCore : t.statusInit);
          setPct((k + (p.phase === "read" ? p.p : 0)) / idx.length);
        });
        const ws: OcrWord[] = r.paras.flatMap((pa) => pa.lines.flatMap((l) => l.words.filter((w) => w.text.trim()).map((w, j, arr) => ({ ...w, text: j < arr.length - 1 ? w.text + " " : w.text }))));
        addTextLayer(out.getPage(n - 1), font, ws, (x, y) => vp.convertToPdfPoint(x, y) as number[]);
        texts.push(`${fmt(t.pageMarker, { n })}\n${toText(r, true)}`);
        words += ws.length;
        confSum += r.conf;
        done++;
        page.cleanup();
        cv.width = cv.height = 0;
        await nextFrame();
      }
      doc.destroy();
      if (!cancelled.current) {
        const bytes = await out.save();
        setRes({ blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), text: texts.join("\n\n"), done, skipped, words, conf: done ? confSum / done : 0 });
      }
    } catch (e) {
      if (!cancelled.current) setErr(`${t.failed} ${e instanceof Error ? e.message.slice(0, 160) : ""}`.trim());
    }
    setBusy(false);
    setStatus("");
    setPct(0);
  };

  const cancel = async () => {
    cancelled.current = true;
    await stop();
    setBusy(false);
    setStatus("");
  };

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={sample} />
      {pdf.bytes && (
        <>
          <Panel className="space-y-3">
            <div>
              <span className="label">{t.languages}</span>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {chosen.map((code) => (
                  <span key={code} className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-section py-0.5 ps-3 pe-0.5 text-sm text-text-primary">
                    {names[code]}
                    <IconButton label={fmt(t.removeLang, { lang: names[code] })} size="sm" className="h-6 w-6 rounded-md touch:h-8 touch:w-8 [&_svg]:h-3 [&_svg]:w-3" onClick={() => setLangs(chosen.filter((x) => x !== code))}>
                      <X size={12} aria-hidden="true" />
                    </IconButton>
                  </span>
                ))}
                <Select
                  aria-label={t.addLanguage}
                  value=""
                  placeholder={t.addLanguage}
                  onChange={(v) => v && langOf(v) && setLangs([...chosen.filter((x) => x !== v), v])}
                  containerClassName="w-52"
                  options={LANGS.filter((l) => !chosen.includes(l.code))
                    .map((l) => ({ value: l.code, label: names[l.code] }))
                    .sort((a, b) => a.label.localeCompare(b.label, locale))}
                />
              </div>
            </div>
            <Controls>
              <Segmented
                showLabel
                label={t.quality}
                value={dpi}
                onChange={setDpi}
                options={[
                  { value: "150", label: t.q150 },
                  { value: "200", label: t.q200 },
                  { value: "300", label: t.q300 },
                ]}
              />
              <MoreOptions c={c} className="w-full">
                <div className="w-44">
                  <Input label={t.pagesLabel} placeholder={t.allPages} dir="ltr" className="font-mono" value={range} onChange={(e) => setRange(e.target.value)} error={idx ? undefined : t.badRange} />
                </div>
                <Check label={t.skipText} v={skipText} set={setSkipText} />
              </MoreOptions>
            </Controls>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" className="gap-1.5" onClick={run} isLoading={busy} disabled={!idx}>
                <Play size={15} aria-hidden="true" />
                {t.start}
              </Button>
              {busy && (
                <Button variant="ghost" onClick={cancel}>
                  {t.cancel}
                </Button>
              )}
              {busy && (
                <span className="text-sm text-text-secondary tabular-nums" aria-live="polite">
                  {status} {pct > 0 ? `· ${Math.round(pct * 100)}%` : ""}
                </span>
              )}
            </div>
            <p className="text-xs text-text-tertiary">{t.downloadOnce}</p>
            <ErrorText msg={err} />
          </Panel>
          {res && (
            <div className="space-y-4">
              <Stats>
                <Stat label={t.pagesRead} value={res.done} hint={res.skipped ? fmt(t.skippedN, { n: res.skipped }) : undefined} />
                <Stat label={t.words} value={res.words.toLocaleString()} />
                <Stat label={t.confidence} value={res.done ? `${Math.round(res.conf)}%` : "-"} hint={res.done && res.conf < 70 ? t.lowConf : undefined} />
              </Stats>
              {res.done === 0 && <p className="rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 p-3 text-sm text-text-primary">{t.allHadText}</p>}
              <FileResult c={c} blob={res.blob} filename={`${baseName(pdf.file?.name ?? "document")}-ocr.pdf`} before={pdf.file?.size} />
              {res.text && <Output value={res.text} c={c} label={t.textLabel} rows={10} mono={false} filename={`${baseName(pdf.file?.name ?? "document")}.txt`} />}
            </div>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
