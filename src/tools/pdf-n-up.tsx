"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, baseName, fmt, type ToolProps, MoreOptions } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { LabeledSegmented, ResultCard } from "./_pdf-2/ui";
import { MM, PAPERS, embedVisible, paperById, placePage } from "./_pdf-2/util";

type Orient = "auto" | "portrait" | "landscape";
type Order = "across" | "down" | "rtl";
const GRIDS: Record<string, [number, number]> = { "2": [2, 1], "4": [2, 2], "6": [3, 2], "8": [4, 2], "9": [3, 3], "16": [4, 4] };

/** Choose sheet size + grid that makes the pages largest. */
function layout(n: string, sheetId: string, orient: Orient, pw: number, ph: number) {
  const [a, b] = GRIDS[n];
  const base = sheetId === "same" ? { w: Math.min(pw, ph), h: Math.max(pw, ph) } : paperById(sheetId);
  const options: { W: number; H: number; cols: number; rows: number }[] = [];
  for (const land of orient === "auto" ? [false, true] : [orient === "landscape"]) {
    const W = land ? base.h : base.w,
      H = land ? base.w : base.h;
    options.push({ W, H, cols: a, rows: b }, { W, H, cols: b, rows: a });
  }
  const score = (o: (typeof options)[number]) => Math.min(o.W / o.cols / pw, o.H / o.rows / ph);
  return options.sort((x, y) => score(y) - score(x))[0];
}

export default function PdfNUp({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [n, setN] = useState("4");
  const [sheet, setSheet] = useState("a4");
  const [orient, setOrient] = useState<Orient>("auto");
  const [order, setOrder] = useState<Order>("across");
  const [margin, setMargin] = useState(8);
  const [gap, setGap] = useState(4);
  const [border, setBorder] = useState(false);
  const [first, setFirst] = useState({ w: 595.28, h: 841.89 });
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!pdf.bytes) return;
    loadPdfLib()
      .then(({ PDFDocument }) => PDFDocument.load(pdf.bytes!, { updateMetadata: false }))
      .then((d) => {
        const p = d.getPage(0);
        const b = p.getCropBox();
        setFirst(p.getRotation().angle % 180 ? { w: b.height, h: b.width } : { w: b.width, h: b.height });
      })
      .catch(() => null);
  }, [pdf.bytes]);
  useEffect(() => setOut(null), [pdf.bytes, n, sheet, orient, order, margin, gap, border]);

  const L = useMemo(() => layout(n, sheet, orient, first.w, first.h), [n, sheet, orient, first]);
  const cellIndex = (k: number) => {
    // Slot k (reading order) -> [col, row]
    if (order === "down") return [Math.floor(k / L.rows), k % L.rows];
    const col = k % L.cols,
      row = Math.floor(k / L.cols);
    return [order === "rtl" ? L.cols - 1 - col : col, row];
  };

  const run = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument, rgb } = await loadPdfLib();
      const src = await PDFDocument.load(pdf.bytes, { updateMetadata: false });
      const doc = await PDFDocument.create();
      const per = +n;
      const m = margin * MM,
        g = gap * MM;
      const cw = (L.W - 2 * m - (L.cols - 1) * g) / L.cols;
      const ch = (L.H - 2 * m - (L.rows - 1) * g) / L.rows;
      const pages = src.getPages();
      for (let i = 0; i < pages.length; i += per) {
        const group = pages.slice(i, i + per);
        const embedded = await embedVisible(doc, group);
        const s = doc.addPage([L.W, L.H]);
        for (let k = 0; k < embedded.length; k++) {
          const [col, row] = cellIndex(k);
          const box = { x: m + col * (cw + g), y: L.H - m - (row + 1) * ch - row * g, w: cw, h: ch };
          const r = await placePage(s, embedded[k], box);
          if (border) s.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.5 });
        }
      }
      setOut(pdfBlob(await doc.save()));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const sheets = Math.ceil(pdf.pages / +n);
  // Schematic preview of one sheet.
  const pv = 160 / Math.max(L.W, L.H);
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {pdf.bytes && (
        <>
          <Controls>
            <LabeledSegmented label={t.perSheet} value={n} onChange={setN} options={Object.keys(GRIDS).map((v) => ({ value: v, label: v }))} />
            <Select
              label={t.sheet}
              value={sheet}
              onChange={setSheet}
              containerClassName="w-44"
              options={[{ value: "same", label: t.sameAsPdf }, ...PAPERS.filter((p) => ["a3", "a4", "a5", "letter", "legal", "tabloid"].includes(p.id)).map((p) => ({ value: p.id, label: p.name }))]}
            />
            <Select
              label={t.orientation}
              value={orient}
              onChange={(v) => setOrient(v as Orient)}
              containerClassName="w-40"
              options={[
                { value: "auto", label: t.auto },
                { value: "portrait", label: t.portrait },
                { value: "landscape", label: t.landscape },
              ]}
            />
            <Select
              label={t.order}
              value={order}
              onChange={(v) => setOrder(v as Order)}
              containerClassName="w-52"
              options={[
                { value: "across", label: t.across },
                { value: "down", label: t.down },
                { value: "rtl", label: t.rtl },
              ]}
            />
          </Controls>
          <div className="grid gap-4 md:grid-cols-[1fr_auto]">
            <Controls>
              <MoreOptions c={c} className="w-full">
                <div className="min-w-48 flex-1">
                  <Slider label={t.margin} value={margin} onChange={setMargin} min={0} max={30} showValue formatValue={(v) => `${v} mm`} thumbLabel={t.margin} />
                </div>
                <div className="min-w-48 flex-1">
                  <Slider label={t.gap} value={gap} onChange={setGap} min={0} max={20} showValue formatValue={(v) => `${v} mm`} thumbLabel={t.gap} />
                </div>
                <Check label={t.border} v={border} set={setBorder} />
              </MoreOptions>
              <Button variant="primary" size="lg" isLoading={busy} onClick={run}>
                {t.create}
              </Button>
            </Controls>
            <div className="panel grid place-items-center" aria-hidden="true">
              <svg width={L.W * pv} height={L.H * pv} className="text-text-tertiary">
                <rect x={0.5} y={0.5} width={L.W * pv - 1} height={L.H * pv - 1} fill="white" stroke="currentColor" />
                {Array.from({ length: +n }, (_, k) => {
                  const [col, row] = cellIndex(k);
                  const m = margin * MM * pv,
                    g = gap * MM * pv;
                  const cw = (L.W * pv - 2 * m - (L.cols - 1) * g) / L.cols,
                    ch = (L.H * pv - 2 * m - (L.rows - 1) * g) / L.rows;
                  const s = Math.min(cw / first.w, ch / first.h);
                  const w = first.w * s,
                    h = first.h * s;
                  const x = m + col * (cw + g) + (cw - w) / 2,
                    y = m + row * (ch + g) + (ch - h) / 2;
                  return (
                    <g key={k}>
                      <rect x={x} y={y} width={w} height={h} className="fill-brand-primary-light stroke-brand-primary" strokeWidth={0.75} />
                      <text x={x + w / 2} y={y + h / 2 + 4} textAnchor="middle" fontSize={11} className="fill-text-primary">
                        {k + 1}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
          <p className="text-sm text-text-secondary">{fmt(t.summary, { pages: pdf.pages, sheets })}</p>
        </>
      )}
      <ErrorText msg={err} />
      <ResultCard c={c} blob={out} filename={`${baseName(pdf.file?.name ?? "pdf")}-${n}-up.pdf`} text={fmt(t.sheets, { n: sheets })} />
      {out && <p className="text-xs text-text-tertiary">{t.note}</p>}
    </div>
  );
}
