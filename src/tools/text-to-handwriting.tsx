"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Check, Controls, ErrorText, Segmented, download, fmt, type ToolProps } from "./kit";
import { ColorField } from "./_design/ui";
import { PAGE_H, PAGE_W, drawPage, wrapPages, type HwOpts, type Paper } from "./_text-3/handwriting";
import { TextInput } from "./_text/TextInput";

// Handwriting families on Google Fonts (all under the SIL Open Font License or Apache 2.0).
const FONTS = ["Caveat", "Homemade Apple", "Indie Flower", "Patrick Hand", "Shadows Into Light", "Kalam", "Gloria Hallelujah", "Reenie Beanie", "Nothing You Could Do", "Dawning of a New Day"];
const DEVICE = "cursive";
const INKS: Record<string, string> = { blue: "#1f3b8f", black: "#1b1b1f", red: "#b3261e", green: "#1d6b3a" };

const SAMPLE = `Dear diary,

Today I finally tried writing notes on the computer and printing them so they look handwritten. The letters wobble a little, the lines drift, and nobody can tell the difference at a glance.

Tomorrow: finish the history assignment, buy milk, call grandma.`;

function useHandwritingFonts(enabled: boolean) {
  useEffect(() => {
    if (!enabled || document.getElementById("nifkit-hw-fonts")) return;
    const el = document.createElement("link");
    el.id = "nifkit-hw-fonts";
    el.rel = "stylesheet";
    el.href = "https://fonts.googleapis.com/css2?" + FONTS.map((f) => "family=" + f.replace(/ /g, "+")).join("&") + "&display=swap";
    document.head.appendChild(el);
  }, [enabled]);
}

export default function TextToHandwriting({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [font, setFont] = useState("Caveat");
  const [size, setSize] = useState(46);
  const [ink, setInk] = useState("blue");
  const [customInk, setCustomInk] = useState("#5b2a86");
  const [paper, setPaper] = useState<Paper>("lined");
  const [paperColor, setPaperColor] = useState("#fffdf6");
  const [lineGap, setLineGap] = useState(58);
  const [jitter, setJitter] = useState(0.5);
  const [wordSpace, setWordSpace] = useState(4);
  const [margin, setMargin] = useState(true);
  const [seed, setSeed] = useState(1);
  const [page, setPage] = useState(0);
  const [fontsReady, setFontsReady] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useHandwritingFonts(font !== DEVICE);
  useEffect(() => {
    if (font === DEVICE) return;
    let live = true;
    document.fonts
      .load(`40px "${font}"`, "Handwriting")
      .then(() => live && setFontsReady((n) => n + 1))
      .catch(() => live && setErr(t.fontFail));
    // The stylesheet may arrive after the first load() call; listen for late fonts too.
    const done = () => live && setFontsReady((n) => n + 1);
    document.fonts.addEventListener("loadingdone", done);
    return () => {
      live = false;
      document.fonts.removeEventListener("loadingdone", done);
    };
  }, [font, t.fontFail]);
  const o: HwOpts = { font: font === DEVICE ? "cursive" : font, size, ink: ink === "custom" ? customInk : INKS[ink], paper, paperColor, lineGap, jitter, wordSpace, margin, seed };
  const opts = useDeferredValue(o);
  const dText = useDeferredValue(text);
  const pages = useMemo(() => {
    if (typeof document === "undefined") return [[]] as string[][];
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${opts.size}px "${opts.font}", cursive`;
    return wrapPages(dText, (s) => ctx.measureText(s).width, opts);
    // fontsReady re-measures once the font has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dText, opts.size, opts.font, opts.lineGap, opts.wordSpace, fontsReady]);
  const cur = Math.min(page, pages.length - 1);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    drawPage(ctx, pages[cur], opts, cur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, cur, JSON.stringify(opts), fontsReady]);

  const renderAll = async () => {
    const out: Blob[] = [];
    const cv = document.createElement("canvas");
    cv.width = PAGE_W;
    cv.height = PAGE_H;
    const ctx = cv.getContext("2d")!;
    for (let i = 0; i < pages.length; i++) {
      drawPage(ctx, pages[i], o, i);
      out.push(await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("PNG"))), "image/png")));
      await new Promise((r) => setTimeout(r, 0));
    }
    return out;
  };
  const savePng = async () => {
    setBusy(true);
    setErr(null);
    try {
      const blobs = await renderAll();
      if (blobs.length === 1) return download(blobs[0], "handwriting.png", "image/png");
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      blobs.forEach((b, i) => zip.file(`handwriting-page-${i + 1}.png`, b));
      download(await zip.generateAsync({ type: "blob" }), "handwriting-pages.zip", "application/zip");
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  };
  const savePdf = async () => {
    setBusy(true);
    setErr(null);
    try {
      const blobs = await renderAll();
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await PDFDocument.create();
      for (const b of blobs) {
        const img = await pdf.embedPng(await b.arrayBuffer());
        const p = pdf.addPage([595.28, 841.89]);
        p.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
      }
      download(new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" }), "handwriting.pdf", "application/pdf");
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.font} value={font} onChange={setFont} options={[...FONTS.map((f) => ({ value: f, label: f })), { value: DEVICE, label: t.deviceFont }]} containerClassName="w-56" searchable />
        <Segmented
          label={t.ink}
          showLabel
          value={ink}
          onChange={setInk}
          options={[
            { value: "blue", label: t.blue },
            { value: "black", label: t.black },
            { value: "red", label: t.red },
            { value: "green", label: t.green },
            { value: "custom", label: t.custom },
          ]}
        />
        {ink === "custom" && <ColorField label={t.inkColor} value={customInk} onChange={setCustomInk} className="w-48" />}
        <Segmented
          label={t.paper}
          showLabel
          value={paper}
          onChange={setPaper}
          options={[
            { value: "lined", label: t.lined },
            { value: "college", label: t.college },
            { value: "grid", label: t.grid },
            { value: "dotted", label: t.dotted },
            { value: "plain", label: t.plain },
          ]}
        />
        <ColorField label={t.paperColor} value={paperColor} onChange={setPaperColor} className="w-48" />
      </Controls>
      <Controls>
        <div className="w-48">
          <Slider label={t.size} value={size} onChange={setSize} min={20} max={90} showValue formatValue={(n) => `${n}px`} thumbLabel={t.size} />
        </div>
        <div className="w-48">
          <Slider label={t.lineGap} value={lineGap} onChange={setLineGap} min={36} max={110} showValue formatValue={(n) => `${n}px`} thumbLabel={t.lineGap} />
        </div>
        <div className="w-48">
          <Slider label={t.messiness} value={jitter} onChange={setJitter} min={0} max={1} step={0.05} showValue formatValue={(n) => `${Math.round(n * 100)}%`} thumbLabel={t.messiness} />
        </div>
        <div className="w-48">
          <Slider label={t.wordSpace} value={wordSpace} onChange={setWordSpace} min={0} max={30} showValue formatValue={(n) => `${n}px`} thumbLabel={t.wordSpace} />
        </div>
        <Check label={t.margin} v={margin} set={setMargin} />
        <Button type="button" variant="secondary" size="sm" onClick={() => setSeed((s) => s + 1)}>
          {t.reshuffle}
        </Button>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <TextInput value={text} set={setText} c={c} openLabel={t.openFile} example={SAMPLE} exampleLabel={t.example} placeholder={t.placeholder} className="min-h-72" />
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm text-text-secondary">
              <Button type="button" size="sm" variant="ghost" disabled={cur <= 0} onClick={() => setPage(cur - 1)}>
                {t.prev}
              </Button>
              <span aria-live="polite">{fmt(t.pageOf, { n: cur + 1, total: pages.length })}</span>
              <Button type="button" size="sm" variant="ghost" disabled={cur >= pages.length - 1} onClick={() => setPage(cur + 1)}>
                {t.next}
              </Button>
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={savePng} isLoading={busy} disabled={busy}>
                <Download className="h-4 w-4" /> PNG
              </Button>
              <Button type="button" size="sm" variant="primary" onClick={savePdf} isLoading={busy} disabled={busy}>
                <Download className="h-4 w-4" /> PDF
              </Button>
            </div>
          </div>
          <canvas ref={canvas} width={PAGE_W} height={PAGE_H} role="img" aria-label={t.preview} className="h-auto w-full rounded-xl border border-border shadow-card" />
          <ErrorText msg={err} />
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.fontNote}</p>
    </div>
  );
}
