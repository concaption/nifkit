"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, FileResult, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { PdfPicker, usePdf } from "./_pdf-4/picker";
import { plainSample } from "./_pdf-4/sample";

type Mode = "positions" | "every";
type SizeMode = "match" | "a4" | "letter" | "legal" | "a5" | "custom";
const SIZES: Record<Exclude<SizeMode, "match" | "custom">, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a5: [419.53, 595.28] };
const MM = 72 / 25.4;

type PageInfo = { w: number; h: number; rot: number };

export default function PdfAddBlankPage({ t, c }: ToolProps) {
  const pdf = usePdf();
  const [info, setInfo] = useState<PageInfo[]>([]);
  const [mode, setMode] = useState<Mode>("positions");
  const [after, setAfter] = useState("");
  const [atStart, setAtStart] = useState(false);
  const [atEnd, setAtEnd] = useState(true);
  const [every, setEvery] = useState<number | null>(1);
  const [skipLast, setSkipLast] = useState(false);
  const [count, setCount] = useState<number | null>(1);
  const [size, setSize] = useState<SizeMode>("match");
  const [landscape, setLandscape] = useState(false);
  const [cw, setCw] = useState<number | null>(210);
  const [ch, setCh] = useState<number | null>(297);
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setInfo([]);
    setOut(null);
    setErr("");
    if (!pdf.bytes) return;
    loadPdfLib()
      .then(async (L) => {
        const doc = await L.PDFDocument.load(pdf.bytes!, { updateMetadata: false });
        setInfo(doc.getPages().map((p) => ({ ...p.getSize(), w: p.getWidth(), h: p.getHeight(), rot: p.getRotation().angle })));
      })
      .catch((e) => setErr(/encrypt/i.test(String(e)) ? t.encrypted : t.badPdf));
  }, [pdf.bytes, t]);

  const n = info.length;
  // Gap positions: g = number of original pages before the inserted blanks (0 = before page 1, n = after the last).
  const plan = useMemo(() => {
    if (!n) return { gaps: [] as number[], error: "" };
    const set = new Set<number>();
    if (mode === "positions") {
      if (atStart) set.add(0);
      if (atEnd) set.add(n);
      for (const part of after.split(/[,;\s]+/).filter(Boolean)) {
        const m = /^(\d+)(?:-(\d+))?$/.exec(part);
        if (!m) return { gaps: [], error: fmt(t.badList, { part }) };
        const a = +m[1],
          b = m[2] ? +m[2] : a;
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
          if (i < 1 || i > n) return { gaps: [], error: fmt(t.outOfRange, { part, n }) };
          set.add(i);
        }
      }
    } else {
      const k = Math.max(1, every ?? 1);
      for (let g = k; g <= n; g += k) if (!(skipLast && g === n)) set.add(g);
    }
    return { gaps: [...set].sort((a, b) => a - b), error: "" };
  }, [n, mode, after, atStart, atEnd, every, skipLast, t]);

  const per = Math.max(1, Math.min(50, count ?? 1));
  const added = plan.gaps.length * per;

  const run = async () => {
    if (!pdf.bytes || !plan.gaps.length) return;
    setBusy(true);
    setErr("");
    try {
      const L = await loadPdfLib();
      const doc = await L.PDFDocument.load(pdf.bytes, { updateMetadata: false });
      const pages = doc.getPages();
      // Insert from the end so earlier indexes stay valid.
      for (const g of [...plan.gaps].reverse()) {
        const ref = pages[Math.max(0, g - 1)] ?? pages[0];
        let dims: [number, number];
        let rot = 0;
        if (size === "match") {
          const box = ref.getMediaBox();
          dims = [box.width, box.height];
          rot = ref.getRotation().angle;
        } else {
          const base: [number, number] = size === "custom" ? [(cw ?? 210) * MM, (ch ?? 297) * MM] : SIZES[size];
          dims = landscape ? [Math.max(...base), Math.min(...base)] : size === "custom" ? base : [Math.min(...base), Math.max(...base)];
        }
        for (let k = 0; k < per; k++) {
          const p = doc.insertPage(g, dims);
          if (rot) p.setRotation(L.degrees(rot));
        }
      }
      setOut(pdfBlob(await doc.save()));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  // Order preview: page numbers with blanks marked.
  const preview = useMemo(() => {
    const items: { label: string; blank: boolean }[] = [];
    const gaps = new Set(plan.gaps);
    for (let g = 0; g <= n; g++) {
      if (gaps.has(g)) for (let k = 0; k < per; k++) items.push({ label: "+", blank: true });
      if (g < n) items.push({ label: String(g + 1), blank: false });
    }
    return items;
  }, [plan.gaps, n, per]);

  const reset = () => setOut(null);
  return (
    <div className="space-y-4">
      <PdfPicker pdf={pdf} c={c} hint={t.hint} sample={plainSample} detail={n ? fmt(t.pages, { n }) : undefined} />
      <ErrorText msg={err} />
      {n > 0 && (
        <>
          <Controls>
            <Segmented
              label={t.where}
              showLabel
              value={mode}
              onChange={(v) => (setMode(v), reset())}
              options={[
                { value: "positions", label: t.modePositions },
                { value: "every", label: t.modeEvery },
              ]}
            />
            {mode === "positions" ? (
              <>
                <div className="w-52">
                  <Input label={t.afterPages} value={after} onChange={(e) => (setAfter(e.target.value), reset())} placeholder="2, 5-7" dir="ltr" />
                </div>
                <Check label={t.atStart} v={atStart} set={(v) => (setAtStart(v), reset())} />
                <Check label={t.atEnd} v={atEnd} set={(v) => (setAtEnd(v), reset())} />
              </>
            ) : (
              <>
                <div className="w-40">
                  <NumberField label={t.everyN} value={every} onChange={(v) => (setEvery(v), reset())} min={1} max={Math.max(1, n)} step={1} />
                </div>
                <Check label={t.skipLast} v={skipLast} set={(v) => (setSkipLast(v), reset())} />
              </>
            )}
            <div className="w-32">
              <NumberField label={t.count} value={count} onChange={(v) => (setCount(v), reset())} min={1} max={50} step={1} />
            </div>
          </Controls>
          <Controls>
            <div className="w-52">
              <Select
                label={t.size}
                value={size}
                onChange={(v) => (setSize(v as SizeMode), reset())}
                options={[
                  { value: "match", label: t.sizeMatch },
                  { value: "a4", label: "A4" },
                  { value: "letter", label: "US Letter" },
                  { value: "legal", label: "US Legal" },
                  { value: "a5", label: "A5" },
                  { value: "custom", label: t.sizeCustom },
                ]}
              />
            </div>
            {size === "custom" && (
              <>
                <div className="w-32">
                  <NumberField label={t.width} value={cw} onChange={(v) => (setCw(v), reset())} min={20} max={2000} step={1} suffix="mm" />
                </div>
                <div className="w-32">
                  <NumberField label={t.height} value={ch} onChange={(v) => (setCh(v), reset())} min={20} max={2000} step={1} suffix="mm" />
                </div>
              </>
            )}
            {size !== "match" && size !== "custom" && <Check label={t.landscape} v={landscape} set={(v) => (setLandscape(v), reset())} />}
            <Button variant="primary" isLoading={busy} disabled={!plan.gaps.length || !!plan.error} onClick={run}>
              {fmt(t.insert, { n: added })}
            </Button>
          </Controls>
          <ErrorText msg={plan.error} />
          {!plan.error && !plan.gaps.length && <p className="text-sm text-text-tertiary">{t.nothing}</p>}
          <div className="panel">
            <p className="mb-2 text-sm text-text-secondary">{fmt(t.result, { before: n, after: n + added })}</p>
            <div className="flex max-h-48 flex-wrap gap-1.5 overflow-auto" dir="ltr">
              {preview.slice(0, 600).map((p, i) => (
                <span key={i} className={`grid h-8 min-w-7 place-items-center rounded-md border px-1.5 text-xs tabular-nums ${p.blank ? "border-dashed border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border text-text-secondary"}`} title={p.blank ? t.blank : undefined}>
                  {p.label}
                </span>
              ))}
            </div>
          </div>
          <FileResult c={c} blob={out} filename={`${pdf.file ? baseName(pdf.file.name) : "document"}-with-blanks.pdf`} />
        </>
      )}
    </div>
  );
}
